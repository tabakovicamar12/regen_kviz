// Lambda entry point behind API Gateway (HTTP API); SAM builds this package into "bootstrap".
// Storage is DynamoDB (TABLE_NAME). For local development and Vercel see cmd/server.
package main

import (
	"context"
	"log/slog"
	"os"

	"github.com/aws/aws-lambda-go/lambda"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/api"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/config"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/store"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	ctx := context.Background()

	awsCfg, err := awsconfig.LoadDefaultConfig(ctx)
	if err != nil {
		log.Error("aws config", "err", err)
		os.Exit(1)
	}
	st := store.NewDynamo(dynamodb.NewFromConfig(awsCfg), os.Getenv("TABLE_NAME"))

	svc, err := config.Service(ctx, st, log)
	if err != nil {
		log.Error("service setup", "err", err)
		os.Exit(1)
	}
	lambda.Start(api.LambdaAdapter(api.New(svc, log)))
}
