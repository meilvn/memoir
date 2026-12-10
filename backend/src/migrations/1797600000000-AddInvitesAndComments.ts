import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm'

/**
 * Phase 2 迁移：
 * 1) families 新增 invite_code / invite_expires_at（家庭一次性邀请码）
 * 2) 新增 media_comments 表（家人故事接龙 / 补充记忆）
 */
export class AddInvitesAndComments1797600000000 implements MigrationInterface {
  name = 'AddInvitesAndComments1797600000000'

  public async up(q: QueryRunner): Promise<void> {
    const famCols: Array<{ name: string }> = await q.query(`PRAGMA table_info("families")`)
    const famNames = new Set(famCols.map((c) => c.name))

    if (!famNames.has('invite_code')) {
      await q.addColumn(
        'families',
        new TableColumn({ name: 'invite_code', type: 'varchar', length: '16', isNullable: true }),
      )
    }
    if (!famNames.has('invite_expires_at')) {
      await q.addColumn(
        'families',
        new TableColumn({ name: 'invite_expires_at', type: 'datetime', isNullable: true }),
      )
    }
    await q.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_families_invite_code" ON "families" ("invite_code")`,
    )

    await q.query(`
      CREATE TABLE IF NOT EXISTS "media_comments" (
        "id" varchar PRIMARY KEY NOT NULL,
        "media_id" varchar NOT NULL,
        "user_id" varchar NOT NULL,
        "content" text NOT NULL,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "FK_media_comments_media" FOREIGN KEY ("media_id") REFERENCES "media" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_media_comments_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `)
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_media_comments_media_id" ON "media_comments" ("media_id")`,
    )
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "IDX_media_comments_media_id"`)
    await q.query(`DROP TABLE IF EXISTS "media_comments"`)
    await q.query(`DROP INDEX IF EXISTS "UQ_families_invite_code"`)
    const famCols: Array<{ name: string }> = await q.query(`PRAGMA table_info("families")`)
    const famNames = new Set(famCols.map((c) => c.name))
    if (famNames.has('invite_expires_at')) {
      await q.query(`ALTER TABLE "families" DROP COLUMN "invite_expires_at"`)
    }
    if (famNames.has('invite_code')) {
      await q.query(`ALTER TABLE "families" DROP COLUMN "invite_code"`)
    }
  }
}
