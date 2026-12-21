package store

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

// Dynamo keeps everything in one table with a string partition key "pk":
//
//	s#<sessionId>  data (JSON), version, expiresAt (TTL attribute)
//	c#<choiceKey>  value (JSON of the cached pick or result choice)
type Dynamo struct {
	db    *dynamodb.Client
	table string
	now   func() time.Time
}

func NewDynamo(db *dynamodb.Client, table string) *Dynamo {
	return &Dynamo{db: db, table: table, now: time.Now}
}

func sessionKey(id string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"pk": &types.AttributeValueMemberS{Value: "s#" + id}}
}

func num(n int64) *types.AttributeValueMemberN {
	return &types.AttributeValueMemberN{Value: strconv.FormatInt(n, 10)}
}

func isConditionFailed(err error) bool {
	var cfe *types.ConditionalCheckFailedException
	return errors.As(err, &cfe)
}

func (d *Dynamo) put(ctx context.Context, s *Session, version int, condition string, values map[string]types.AttributeValue) error {
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	item := sessionKey(s.ID)
	item["data"] = &types.AttributeValueMemberS{Value: string(data)}
	item["version"] = num(int64(version))
	item["expiresAt"] = num(s.ExpiresAt.Unix())
	_, err = d.db.PutItem(ctx, &dynamodb.PutItemInput{
		TableName:                 aws.String(d.table),
		Item:                      item,
		ConditionExpression:       aws.String(condition),
		ExpressionAttributeValues: values,
	})
	if isConditionFailed(err) {
		return ErrConflict
	}
	return err
}

func (d *Dynamo) Create(ctx context.Context, s *Session) error {
	if err := d.put(ctx, s, 1, "attribute_not_exists(pk)", nil); err != nil {
		return err
	}
	s.Version = 1
	return nil
}

func (d *Dynamo) Get(ctx context.Context, id string) (*Session, error) {
	out, err := d.db.GetItem(ctx, &dynamodb.GetItemInput{
		TableName:      aws.String(d.table),
		Key:            sessionKey(id),
		ConsistentRead: aws.Bool(true),
	})
	if err != nil {
		return nil, err
	}
	data, ok1 := out.Item["data"].(*types.AttributeValueMemberS)
	ver, ok2 := out.Item["version"].(*types.AttributeValueMemberN)
	if !ok1 || !ok2 {
		return nil, ErrNotFound
	}
	var s Session
	if err := json.Unmarshal([]byte(data.Value), &s); err != nil {
		return nil, err
	}
	// The TTL sweep can run up to a few days late, so expiry is checked here too.
	if d.now().After(s.ExpiresAt) {
		return nil, ErrNotFound
	}
	if s.Version, err = strconv.Atoi(ver.Value); err != nil {
		return nil, err
	}
	return &s, nil
}

func (d *Dynamo) Save(ctx context.Context, s *Session) error {
	err := d.put(ctx, s, s.Version+1, "version = :v", map[string]types.AttributeValue{":v": num(int64(s.Version))})
	if err != nil {
		return err
	}
	s.Version++
	return nil
}

func (d *Dynamo) Delete(ctx context.Context, id string) error {
	_, err := d.db.DeleteItem(ctx, &dynamodb.DeleteItemInput{TableName: aws.String(d.table), Key: sessionKey(id)})
	return err
}

func choiceKey(key string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"pk": &types.AttributeValueMemberS{Value: "c#" + key}}
}

func (d *Dynamo) GetChoice(ctx context.Context, key string) (string, bool, error) {
	out, err := d.db.GetItem(ctx, &dynamodb.GetItemInput{
		TableName:      aws.String(d.table),
		Key:            choiceKey(key),
		ConsistentRead: aws.Bool(true),
	})
	if err != nil {
		return "", false, err
	}
	v, ok := out.Item["value"].(*types.AttributeValueMemberS)
	if !ok {
		return "", false, nil
	}
	return v.Value, true, nil
}

func (d *Dynamo) PutChoice(ctx context.Context, key, value string) (string, error) {
	item := choiceKey(key)
	item["value"] = &types.AttributeValueMemberS{Value: value}
	_, err := d.db.PutItem(ctx, &dynamodb.PutItemInput{
		TableName:           aws.String(d.table),
		Item:                item,
		ConditionExpression: aws.String("attribute_not_exists(pk)"),
	})
	if isConditionFailed(err) {
		existing, _, err := d.GetChoice(ctx, key)
		return existing, err
	}
	return value, err
}
