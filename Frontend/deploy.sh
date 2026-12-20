#!/bin/sh
# Builds the website as static files and publishes it on AWS Amplify Hosting.
#   AWS_PROFILE=<profile> ./deploy.sh
# Needs .env.local with the backend stack outputs. The first run creates the Amplify app.
set -eu
cd "$(dirname "$0")"
export AWS_REGION="${AWS_REGION:-ap-south-1}" AWS_PAGER=""
APP_NAME="${APP_NAME:-mandap}"
BRANCH="${BRANCH:-mandap}" # the first part of the address: https://<BRANCH>.<app id>.amplifyapp.com

[ -f .env.local ] || { echo "Missing .env.local (see .env.example)"; exit 1; }
rm -rf .output
STATIC_SITE=1 npm run build
[ -f .output/public/_shell.html ] || { echo "The build made no _shell.html"; exit 1; }

app=$(aws amplify list-apps --query "apps[?name=='$APP_NAME'].appId | [0]" --output text)
if [ "$app" = "None" ]; then
  # Every address that is not a file opens the page shell; the app then shows the right page.
  app=$(aws amplify create-app --name "$APP_NAME" --platform WEB --query app.appId --output text \
    --custom-rules '[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>","target":"/_shell.html","status":"200"}]')
fi
aws amplify get-branch --app-id "$app" --branch-name "$BRANCH" >/dev/null 2>&1 ||
  aws amplify create-branch --app-id "$app" --branch-name "$BRANCH" --stage PRODUCTION >/dev/null

zip=$(mktemp -d)/site.zip
(cd .output/public && zip -qr "$zip" .)
set -- $(aws amplify create-deployment --app-id "$app" --branch-name "$BRANCH" --query '[jobId,zipUploadUrl]' --output text)
curl -sSf -H "Content-Type: application/zip" -T "$zip" "$2"
aws amplify start-deployment --app-id "$app" --branch-name "$BRANCH" --job-id "$1" >/dev/null

while :; do
  status=$(aws amplify get-job --app-id "$app" --branch-name "$BRANCH" --job-id "$1" --query job.summary.status --output text)
  case "$status" in
    SUCCEED) break ;;
    FAILED | CANCELLED) echo "Deployment $status"; exit 1 ;;
  esac
  sleep 3
done
echo "Live at https://$BRANCH.$app.amplifyapp.com"
echo "This address must be in AllowedOrigins of the backend stack (backend-aws/samconfig.toml)."
