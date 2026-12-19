// Owned disposable fixtures. ALL Meta providers are injected fakes; never sends ads or mail.
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { strategyDB } from "../lib/estrategia/db";
import { createServiceClient } from "../lib/supabase/service";
import {
  runAutomation,
  stopAutomation,
  type AutomationProvider,
} from "../lib/ads/automation";
import { automationSchema, type Sample } from "../lib/ads/automation-model";
import type { Context } from "../lib/ads/automation-meta";
async function main() {
  const db = strategyDB(),
    service = createServiceClient(),
    brand = randomUUID(),
    member = randomUUID(),
    pub = randomUUID();
  let user = "";
  const account = "998877665544",
    page = "987654321";
  const calls: { tool: string; args: Record<string, unknown> }[] = [];
  const ads = new Map<string, Record<string, unknown>>();
  let next = 1000,
    ambiguous = false;
  let samples: Sample[] = [];
  const mainSet = {
    id: "111",
    name: "Principal",
    campaignId: "222",
    campaign: "Principal",
    objective: "OUTCOME_SALES",
    goal: "OFFSITE_CONVERSIONS",
    destination: "WEBSITE",
    status: "ACTIVE",
    budget: "existente",
    currency: "USD",
  };
  let context: Context = {
    accountId: account,
    pageId: page,
    instagramId: null,
    currency: "USD",
    main: mainSet,
    test: mainSet,
    template: { id: "444", name: "Referencia", link: "https://example.com" },
    signature: "owned-test",
  };
  const api: AutomationProvider = {
    executionPermission: async () => true,
    validateAutomation: async () => ({
      context,
      creative: {
        object_story_spec: {
          page_id: page,
          video_data: {
            call_to_action: {
              type: "SHOP_NOW",
              value: { link: "https://example.com" },
            },
          },
        },
      },
    }),
    alertReadings: async () => [],
    revisar: async () => ({ message: "Copy revisado por el agente de prueba", title: "Título", cta: "SHOP_NOW", notas: "" }),
    liveSamples: async () => ({
      range: { since: "2026-11-08", until: "2026-12-05" },
      samples,
    }),
    readVideo: async () => ({
      status: { video_status: "ready" },
      picture: "https://example.com/thumb.jpg",
    }),
    readEntity: async (id) => {
      const a = ads.get(id);
      assert(a);
      return a;
    },
    metaOperation: async (_account, tool, args) => {
      assert.equal(_account, account);
      calls.push({ tool, args });
      assert(!JSON.stringify(args).includes("daily_budget"));
      if (tool === "ads_creative_upload_media") return { video_id: "999" };
      if (tool === "ads_create_ad") {
        if (ambiguous) throw Error("Timeout after server accepted write");
        const id = String(next++);
        ads.set(id, {
          id,
          account_id: account,
          adset_id: args.ad_set_id,
          creative: { id: "765", object_story_spec: { page_id: page } },
          status: "PAUSED",
          effective_status: "PAUSED",
        });
        return { ad_id: id };
      }
      const a = ads.get(String(args.entity_id));
      assert(a);
      if (tool === "ads_activate_entity") {
        assert.deepEqual(args.object_ids, [args.entity_id]);
        a.status = "ACTIVE";
        a.effective_status = "ACTIVE";
        return { status: "ACTIVE" };
      }
      if (tool === "ads_update_entity") {
        assert.equal(args.fields, '{"status":"PAUSED"}');
        a.status = "PAUSED";
        a.effective_status = "PAUSED";
        return { is_draft: false };
      }
      throw Error("Unexpected tool");
    },
  };
  try {
    const u = await service.auth.admin.createUser({
      email: `qa-ads-engine-${brand}@example.com`,
      password: randomBytes(22).toString("hex"),
      email_confirm: true,
    });
    assert.ifError(u.error);
    user = u.data.user!.id;
    await db.query(
      "insert into marcas(id,slug,nombre,activa) values($1,$2,'QA motor Ads',true)",
      [brand, `qa-engine-${brand}`],
    );
    await db.query(
      "insert into team_members(id,auth_user_id,email,nombre,rol_base,activo,marcas_acceso,permisos_override) values($1,$2,$3,'QA motor','director',true,$4,$5)",
      [
        member,
        user,
        `qa-ads-engine-${brand}@example.com`,
        [brand],
        { marcas: { acceso: true }, metricas: { acceso: true } },
      ],
    );
    await db.query(
      "insert into meta_brand_accounts(marca_id,ad_account_id,facebook_page_id,configured_by) values($1,$2,$3,$4)",
      [brand, account, page, user],
    );
    await db.query(
      "insert into publicaciones(id,marca_id,nombre,copy,objetivos,tipo_contenido,editado,video_aprobado,video_con_musica_url,estado) values($1,$2,'QA video','Copy aprobado',ARRAY['Anuncio'],ARRAY['REEL'],true,true,'https://example.com/qa.mp4','aprobar')",
      [pub, brand],
    );
    const config = automationSchema.parse({
      strategy: "same_adset",
      mainAdsetId: "111",
      templateAdId: "444",
    });
    const plan = (
      await db.query(
        "insert into ads_automation_plans(marca_id,account_id,config,context,enabled,authorized_by) values($1,$2,$3,$4,true,$5) returning id",
        [brand, account, config, context, user],
      )
    ).rows[0].id;
    const jobs = async () =>
      (
        await db.query("select * from ads_automation_jobs where plan_id=$1", [
          plan,
        ])
      ).rows;
    const reset = async () => {
      await db.query("delete from ads_automation_jobs where plan_id=$1", [
        plan,
      ]);
      await db.query(
        "update ads_content_state set ad_id=null,stage='cola',approved_fingerprint=fingerprint where publicacion_id=$1",
        [pub],
      );
      calls.length = 0;
      ads.clear();
      samples = [];
      ambiguous = false;
    };
    const launch = async () => {
      await runAutomation(brand, api);
      await runAutomation(brand, api);
      await runAutomation(brand, api);
      assert.equal((await jobs())[0].state, "testing");
    };
    await launch();
    assert.equal(calls.filter((x) => x.tool === "ads_create_ad").length, 1);
    await runAutomation(brand, api);
    assert.equal(calls.filter((x) => x.tool === "ads_create_ad").length, 1);
    let j = (await jobs())[0];
    samples = [
      { id: j.ad_id, results: 0, spend: 200, ageDays: 10, status: "ACTIVE" },
      { id: "ref1", results: 200, spend: 200, ageDays: 10, status: "ACTIVE" },
      { id: "ref2", results: 180, spend: 220, ageDays: 10, status: "ACTIVE" },
    ];
    await runAutomation(brand, api);
    assert.equal(
      (await jobs())[0].state,
      "testing",
      "cooldown protects new test",
    );
    await db.query(
      "update ads_automation_jobs set last_action_at=now()-interval '3 days' where id=$1",
      [j.id],
    );
    await runAutomation(brand, api);
    assert.equal((await jobs())[0].state, "paused");
    assert.equal(calls.filter((x) => x.tool === "ads_update_entity").length, 1);
    await reset();
    await runAutomation(brand, api);
    await db.query(
      "update publicaciones set copy='Changed version' where id=$1",
      [pub],
    );
    await runAutomation(brand, api);
    assert.equal((await jobs())[0].state, "blocked");
    assert.equal(calls.filter((x) => x.tool === "ads_create_ad").length, 0);
    await reset();
    await runAutomation(brand, api);
    ambiguous = true;
    await runAutomation(brand, api);
    assert.equal((await jobs())[0].state, "blocked");
    await db.query(
      "update ads_automation_jobs set state='processing' where plan_id=$1",
      [plan],
    );
    await runAutomation(brand, api);
    assert.equal(
      calls.filter((x) => x.tool === "ads_create_ad").length,
      1,
      "ambiguous creation never retries",
    );
    await reset();
    context = {
      ...context,
      test: { ...mainSet, id: "333", campaignId: "555", campaign: "Pruebas" },
    };
    await db.query(
      "update ads_automation_plans set config=$2,context=$3 where id=$1",
      [
        plan,
        { ...config, strategy: "test_campaign", testAdsetId: "333" },
        context,
      ],
    );
    await launch();
    j = (await jobs())[0];
    samples = [
      { id: j.ad_id, results: 200, spend: 200, ageDays: 10, status: "ACTIVE" },
      { id: "ref", results: 180, spend: 220, ageDays: 10, status: "ACTIVE" },
    ];
    await db.query(
      "update ads_automation_jobs set last_action_at=now()-interval '3 days' where id=$1",
      [j.id],
    );
    await runAutomation(brand, api);
    j = (await jobs())[0];
    assert.equal(j.state, "promoted");
    assert.equal(ads.get(j.promoted_ad_id)!.adset_id, "111");
    assert.equal(ads.get(j.promoted_ad_id)!.effective_status, "ACTIVE");
    assert.equal(ads.get(j.ad_id)!.status, "PAUSED");
    assert.equal(calls.filter((x) => x.tool === "ads_create_ad").length, 2);
    await stopAutomation(brand);
    const n = calls.length;
    await assert.rejects(runAutomation(brand, api));
    assert.equal(calls.length, n);
    console.log(
      "PASS engine: durable phases, one ad per version, unchanged budgets, cooldown, relative pauses, revoked approval, ambiguous write blocked, promotion verified before retirement, stop switch",
    );
  } finally {
    await db.query("delete from ads_automation_plans where marca_id=$1", [
      brand,
    ]);
    await db.query("delete from publicaciones where marca_id=$1", [brand]);
    await db.query("delete from marcas where id=$1", [brand]);
    await db.query("delete from team_members where id=$1", [member]);
    if (user) assert.ifError((await service.auth.admin.deleteUser(user)).error);
    await db.end();
  }
}
main().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
