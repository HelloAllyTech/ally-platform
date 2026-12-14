import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH1 (14 Dec 2026): each bot's privacy level and model choice, which the model
 * router obeys. Neither changes anything until the router is switched on.
 *
 * privacy_level — Strict for bots with the Mental health, Young people (minors),
 * Medical (medical, pharmacy) or Care team (care_team_internal) safety pack;
 * Standard for every other bot (Shehbaz, 14 Dec). Existing bots get these
 * defaults.
 *
 * A trigger keeps the rule for every later write, whichever of the ten-odd code
 * paths sets a pack (and any raw SQL): a new bot gets its pack's default, and a
 * pack change moves the level to the new pack's default only when it was still
 * the old pack's default. A level someone set by hand never moves. The same rule
 * is `privacyAfterPackChange` in `src/llm/router/privacy.ts`; a spec keeps the
 * pack lists equal.
 *
 * model_choice — `{ "mode": "standard" }` for every bot, except bots on today's
 * "higher quality" lever (chatbots.model = gpt-5.4), which become
 * `{ "mode": "own", "jobs": { "whatsapp-agent-step": "openai/gpt-5.4" } }` so
 * they behave exactly as today. chatbots.model stays as it is: with the router
 * off, the engine still reads it. A second trigger keeps the answer job's entry
 * in step with chatbots.model from then on, whichever path writes it (the lever
 * now writes the new model choice too); other jobs' choices are never touched.
 */
export class AddPrivacyLevelAndModelChoiceToChatbots1995710000000 implements MigrationInterface {
  name = 'AddPrivacyLevelAndModelChoiceToChatbots1995710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD COLUMN IF NOT EXISTS "privacy_level" varchar(16) NOT NULL DEFAULT 'standard'`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP CONSTRAINT IF EXISTS "CHK_chatbots_privacy_level"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD CONSTRAINT "CHK_chatbots_privacy_level" CHECK ("privacy_level" IN ('strict', 'standard', 'open'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD COLUMN IF NOT EXISTS "model_choice" jsonb NOT NULL DEFAULT '{"mode":"standard"}'`,
    );

    await queryRunner.query(
      `UPDATE "chatbots" SET "privacy_level" = 'strict'
        WHERE "safety_pack" IN ('mental_health', 'minors', 'medical', 'pharmacy', 'care_team_internal')`,
    );
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION chatbot_default_privacy(pack text) RETURNS varchar
        LANGUAGE sql IMMUTABLE AS $$
          SELECT CASE WHEN pack IN ('mental_health', 'minors', 'medical', 'pharmacy', 'care_team_internal')
                      THEN 'strict' ELSE 'standard' END
        $$`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION chatbots_privacy_follows_pack() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF TG_OP = 'INSERT' THEN
            IF NEW.privacy_level IS NULL OR NEW.privacy_level = 'standard' THEN
              NEW.privacy_level := chatbot_default_privacy(NEW.safety_pack);
            END IF;
          ELSIF NEW.safety_pack IS DISTINCT FROM OLD.safety_pack
            AND NEW.privacy_level = OLD.privacy_level
            AND OLD.privacy_level = chatbot_default_privacy(OLD.safety_pack) THEN
            NEW.privacy_level := chatbot_default_privacy(NEW.safety_pack);
          END IF;
          RETURN NEW;
        END
        $$`);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_chatbots_privacy_follows_pack" ON "chatbots"`,
    );
    await queryRunner.query(
      `CREATE TRIGGER "trg_chatbots_privacy_follows_pack"
         BEFORE INSERT OR UPDATE OF "safety_pack" ON "chatbots"
         FOR EACH ROW EXECUTE FUNCTION chatbots_privacy_follows_pack()`,
    );

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION chatbot_openrouter_model(provider text, model text) RETURNS text
        LANGUAGE sql IMMUTABLE AS $$
          SELECT CASE
            WHEN coalesce(trim(model), '') = '' THEN NULL
            WHEN position('/' in model) > 0 THEN trim(model)
            WHEN lower(coalesce(provider, '')) = 'anthropic' OR model ~* '^claude[-.]'
              THEN 'anthropic/' || regexp_replace(regexp_replace(trim(model), '-[0-9]{8}$', ''), '-([0-9]+)-([0-9]+)$', '-\\1.\\2')
            WHEN lower(coalesce(provider, '')) IN ('gemini', 'google') OR model ~* '^gemini[-.]'
              THEN 'google/' || trim(model)
            ELSE 'openai/' || trim(model)
          END
        $$`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION chatbots_model_choice_follows_model() RETURNS trigger
        LANGUAGE plpgsql AS $$
        DECLARE
          own text;
          jobs jsonb;
        BEGIN
          IF TG_OP = 'UPDATE' AND NEW.model IS NOT DISTINCT FROM OLD.model THEN
            RETURN NEW;
          END IF;
          own := chatbot_openrouter_model(NEW.model->>'provider', NEW.model->>'model');
          jobs := coalesce(NEW.model_choice->'jobs', '{}'::jsonb) - 'whatsapp-agent-step';
          IF own IS NOT NULL THEN
            jobs := jobs || jsonb_build_object('whatsapp-agent-step', own);
          END IF;
          IF jobs = '{}'::jsonb THEN
            NEW.model_choice := '{"mode":"standard"}'::jsonb;
          ELSE
            NEW.model_choice := jsonb_build_object('mode', 'own', 'jobs', jobs);
          END IF;
          RETURN NEW;
        END
        $$`);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_chatbots_model_choice_follows_model" ON "chatbots"`,
    );
    await queryRunner.query(
      `CREATE TRIGGER "trg_chatbots_model_choice_follows_model"
         BEFORE INSERT OR UPDATE OF "model" ON "chatbots"
         FOR EACH ROW EXECUTE FUNCTION chatbots_model_choice_follows_model()`,
    );

    // Any model set on a bot today (the "higher quality" lever, or one Ally set by
    // hand) carries over as the bot's own model for the answer job, spelled as
    // OpenRouter names it, so no bot changes model when the router comes on.
    await queryRunner.query(
      `UPDATE "chatbots"
          SET "model_choice" = jsonb_build_object('mode', 'own', 'jobs',
                jsonb_build_object('whatsapp-agent-step',
                  chatbot_openrouter_model("model"->>'provider', "model"->>'model')))
        WHERE chatbot_openrouter_model("model"->>'provider', "model"->>'model') IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_chatbots_privacy_follows_pack" ON "chatbots"`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS chatbots_privacy_follows_pack()`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS chatbot_default_privacy(text)`,
    );
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_chatbots_model_choice_follows_model" ON "chatbots"`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS chatbots_model_choice_follows_model()`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS chatbot_openrouter_model(text, text)`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP CONSTRAINT IF EXISTS "CHK_chatbots_privacy_level"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP COLUMN IF EXISTS "model_choice"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP COLUMN IF EXISTS "privacy_level"`,
    );
  }
}
