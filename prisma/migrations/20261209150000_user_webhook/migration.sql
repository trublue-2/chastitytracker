-- AlterTable
ALTER TABLE "User" ADD COLUMN "webhookUrl" TEXT;
ALTER TABLE "User" ADD COLUMN "notifyWebhook" TEXT NOT NULL DEFAULT 'important';
