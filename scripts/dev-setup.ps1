$ErrorActionPreference = "Stop"

Write-Host "Installing dependencies..."
npm install

Write-Host "Building shared packages..."
npm run build:packages

Write-Host "Generating Prisma client..."
npm run prisma:generate

Write-Host "Setup complete. Copy .env.example to .env, ensure PostgreSQL is running, then run:"
Write-Host "  npm run prisma:migrate:deploy"
Write-Host "  npm run prisma:seed"
Write-Host "  npm run dev:api"
Write-Host "  npm run dev:web"
