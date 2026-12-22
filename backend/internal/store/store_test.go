package store

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/quiz"
)

// Every store must behave the same. The database runs need `docker compose up -d` and:
//
//	TEST_DATABASE_URL=postgres://postgres:test@localhost:5433/postgres
//	TEST_DYNAMODB_ENDPOINT=http://localhost:8000
func stores(t *testing.T) map[string]Store {
	out := map[string]Store{"memory": NewMemory()}
	if url := os.Getenv("TEST_DATABASE_URL"); url != "" {
		pg, err := NewPostgres(context.Background(), url)
		if err != nil {
			t.Fatal(err)
		}
		out["postgres"] = pg
	}
	if endpoint := os.Getenv("TEST_DYNAMODB_ENDPOINT"); endpoint != "" {
		out["dynamodb"] = localDynamo(t, endpoint)
	}
	return out
}

// localDynamo creates a temporary table with the same key as in template.yaml.
func localDynamo(t *testing.T, endpoint string) *Dynamo {
	t.Helper()
	ctx := context.Background()
	db := dynamodb.New(dynamodb.Options{
		Region:       "eu-central-1",
		BaseEndpoint: aws.String(endpoint),
		Credentials: aws.CredentialsProviderFunc(func(context.Context) (aws.Credentials, error) {
			return aws.Credentials{AccessKeyID: "local", SecretAccessKey: "local"}, nil
		}),
	})
	table := aws.String("test-" + time.Now().Format("150405.000000"))
	_, err := db.CreateTable(ctx, &dynamodb.CreateTableInput{
		TableName:            table,
		BillingMode:          types.BillingModePayPerRequest,
		AttributeDefinitions: []types.AttributeDefinition{{AttributeName: aws.String("pk"), AttributeType: types.ScalarAttributeTypeS}},
		KeySchema:            []types.KeySchemaElement{{AttributeName: aws.String("pk"), KeyType: types.KeyTypeHash}},
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = db.DeleteTable(ctx, &dynamodb.DeleteTableInput{TableName: table}) })
	return NewDynamo(db, *table)
}

func TestStoreContract(t *testing.T) {
	for name, st := range stores(t) {
		t.Run(name, func(t *testing.T) {
			ctx := context.Background()
			id := "test" + time.Now().Format("150405.000000")
			s := &Session{ID: id, Answers: quiz.Answers{}, Picks: quiz.Picks{}, ExpiresAt: time.Now().Add(time.Minute)}
			if err := st.Create(ctx, s); err != nil {
				t.Fatal(err)
			}
			defer st.Delete(ctx, id)
			if err := st.Create(ctx, &Session{ID: id, ExpiresAt: s.ExpiresAt}); !errors.Is(err, ErrConflict) {
				t.Fatalf("duplicate create: %v", err)
			}

			a, _ := st.Get(ctx, id)
			b, _ := st.Get(ctx, id)
			a.Answers["sleep_quality"] = "tired"
			if err := st.Save(ctx, a); err != nil {
				t.Fatal(err)
			}
			b.Answers["sleep_quality"] = "rested"
			if err := st.Save(ctx, b); !errors.Is(err, ErrConflict) {
				t.Fatalf("stale save: %v", err)
			}
			got, err := st.Get(ctx, id)
			if err != nil || got.Answers["sleep_quality"] != "tired" || got.Version != a.Version {
				t.Fatalf("after save: %+v %v", got, err)
			}

			if err := st.Delete(ctx, id); err != nil {
				t.Fatal(err)
			}
			if _, err := st.Get(ctx, id); !errors.Is(err, ErrNotFound) {
				t.Fatalf("after delete: %v", err)
			}

			key := "test:" + id
			if v, err := st.PutChoice(ctx, key, "first"); err != nil || v != "first" {
				t.Fatalf("put: %q %v", v, err)
			}
			if v, _ := st.PutChoice(ctx, key, "second"); v != "first" {
				t.Fatalf("second put won: %q", v)
			}
			if v, ok, _ := st.GetChoice(ctx, key); !ok || v != "first" {
				t.Fatalf("get choice: %q %v", v, ok)
			}
		})
	}
}
