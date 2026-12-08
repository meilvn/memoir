import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 基线迁移：创建应用全部基础表。
 *
 * 原实现为空迁移（假定表已由 synchronize 建好），导致全新空库执行
 * migration:run 时后续迁移找不到 users/media 等表而失败。
 * 现改为真正建表，并使用 IF NOT EXISTS：对已由 synchronize 建好表的库同样安全。
 */
export class InitSchema1796543615053 implements MigrationInterface {
  name = 'InitSchema1796543615053'

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" varchar PRIMARY KEY NOT NULL,
        "username" varchar(50) NOT NULL,
        "email" varchar(100) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "nickname" varchar(50),
        "avatar_url" varchar(255),
        "role" varchar(20) NOT NULL DEFAULT ('MEMBER'),
        "reset_token" varchar(255),
        "reset_token_expires" datetime,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "UQ_users_username" UNIQUE ("username")
      )
    `)

    await q.query(`
      CREATE TABLE IF NOT EXISTS "albums" (
        "id" varchar PRIMARY KEY NOT NULL,
        "name" varchar(120) NOT NULL,
        "description" varchar(500),
        "cover_path" varchar(500),
        "is_public" boolean NOT NULL DEFAULT (0),
        "created_by" varchar,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "FK_albums_created_by" FOREIGN KEY ("created_by")
          REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `)

    await q.query(`
      CREATE TABLE IF NOT EXISTS "media" (
        "id" varchar PRIMARY KEY NOT NULL,
        "filename" varchar(255) NOT NULL,
        "original_path" varchar(500) NOT NULL,
        "thumbnail_path" varchar(500) NOT NULL,
        "media_type" varchar(20) NOT NULL,
        "file_size" bigint,
        "mime_type" varchar(50),
        "duration" integer,
        "width" integer NOT NULL,
        "height" integer NOT NULL,
        "taken_at" datetime NOT NULL,
        "year" integer NOT NULL,
        "month" integer NOT NULL,
        "day" integer NOT NULL,
        "exif_data" jsonb,
        "uploaded_by" varchar,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        "is_favorite" boolean NOT NULL DEFAULT (0),
        "album_id" varchar,
        CONSTRAINT "FK_media_uploaded_by" FOREIGN KEY ("uploaded_by")
          REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_media_album_id" FOREIGN KEY ("album_id")
          REFERENCES "albums" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `)

    await q.query(`
      CREATE TABLE IF NOT EXISTS "notes" (
        "id" varchar PRIMARY KEY NOT NULL,
        "media_id" varchar NOT NULL,
        "user_id" varchar NOT NULL,
        "content" text NOT NULL,
        "mood" varchar(20),
        "tags" jsonb,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        "extra_media_ids" jsonb,
        CONSTRAINT "FK_notes_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_notes_media_id" FOREIGN KEY ("media_id")
          REFERENCES "media" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `)

    await q.query(`
      CREATE TABLE IF NOT EXISTS "operation_logs" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar(36),
        "username" varchar(50),
        "module" varchar(30) NOT NULL,
        "action" varchar(30) NOT NULL,
        "method" varchar(10) NOT NULL,
        "path" varchar(255) NOT NULL,
        "target_id" varchar(36),
        "request_body" text,
        "success" boolean NOT NULL DEFAULT (1),
        "status_code" integer NOT NULL,
        "error_message" varchar(500),
        "ip" varchar(45),
        "user_agent" varchar(255),
        "trace_id" varchar(36),
        "created_at" datetime NOT NULL DEFAULT (datetime('now'))
      )
    `)

    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_operation_logs_user_id" ON "operation_logs" ("user_id")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_operation_logs_module" ON "operation_logs" ("module")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_operation_logs_action" ON "operation_logs" ("action")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_operation_logs_trace_id" ON "operation_logs" ("trace_id")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_operation_logs_created_at" ON "operation_logs" ("created_at")`)
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "operation_logs"`)
    await q.query(`DROP TABLE IF EXISTS "notes"`)
    await q.query(`DROP TABLE IF EXISTS "media"`)
    await q.query(`DROP TABLE IF EXISTS "albums"`)
    await q.query(`DROP TABLE IF EXISTS "users"`)
  }
}
