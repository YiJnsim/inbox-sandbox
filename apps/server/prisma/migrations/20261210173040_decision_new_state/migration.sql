/*
  Warnings:

  - Added the required column `new_state` to the `decision` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "decision" ADD COLUMN     "new_state" JSONB NOT NULL;
