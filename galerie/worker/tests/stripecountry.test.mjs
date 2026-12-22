// Pays du compte Stripe Connect (billing.js, connectStripe), avec un Stripe
// simulé : le compte est créé dans le pays choisi ; un compte inachevé ouvert
// dans un autre pays est supprimé puis recréé ; un compte actif ne change
// jamais de pays ; un pays inconnu est refusé.
//
//   node tests/stripecountry.test.mjs        (depuis worker/)

import { connectStripe, refreshStripeStatus } from "../src/billing.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

// Stripe simulé : comptes en mémoire, journal des appels.
let accounts = {};
let calls = [];
let seq = 0;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const method = init.method || "GET";
  const params = new URLSearchParams(init.body || "");
  calls.push(`${method} ${u.pathname}`);
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  let m;
  if (method === "POST" && u.pathname === "/v1/accounts") {
    const id = `acct_test_${++seq}`;
    accounts[id] = { id, country: params.get("country"), charges_enabled: false, payouts_enabled: false };
    return reply(accounts[id]);
  }
  if ((m = /^\/v1\/accounts\/([^/]+)$/.exec(u.pathname))) {
    const acc = accounts[decodeURIComponent(m[1])];
    if (!acc) return reply({ error: { message: "No such account" } }, 404);
    if (method === "DELETE") { delete accounts[acc.id]; return reply({ id: acc.id, deleted: true }); }
    return reply(acc);
  }
  if (method === "POST" && u.pathname === "/v1/account_links") return reply({ url: `https://connect.stripe.test/onboarding/${params.get("account")}` });
  return reply({ error: { message: "route simulée inconnue" } }, 400);
};

// Base simulée : seules les mises à jour du photographe nous intéressent.
function fakeDb(photographer) {
  return {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (/SET stripe_account_id = \?/.test(sql)) photographer.stripe_account_id = args[0];
              if (/SET stripe_account_id = '', stripe_charges_enabled = 0/.test(sql)) { photographer.stripe_account_id = ""; photographer.stripe_charges_enabled = 0; }
              if (/SET stripe_charges_enabled = \?/.test(sql)) photographer.stripe_charges_enabled = args[0];
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}
const env = (p) => ({ STRIPE_SECRET_KEY: "sk_test_simule", DB: fakeDb(p) });
const req = (body) => new Request("https://x/api/admin/stripe/connect", { method: "POST", body: JSON.stringify({ returnUrl: "https://a/r", refreshUrl: "https://a/f", ...body }) });
const ret = async (res) => ({ status: res.status, body: await res.json() });

// 1. Nouveau compte, en France.
const anna = { id: "p1", email: "anna@test.invalid", stripe_account_id: "" };
let r = await ret(await connectStripe(req({ country: "FR" }), env(anna), anna));
check("premier lien : compte créé en France", r.status === 200 && accounts[anna.stripe_account_id]?.country === "FR" && /onboarding/.test(r.body.url), JSON.stringify(r.body));

// 2. Sans pays (ancien écran) : la Belgique, comme avant.
const bert = { id: "p2", email: "bert@test.invalid", stripe_account_id: "" };
await connectStripe(req({}), env(bert), bert);
check("sans pays choisi : Belgique par défaut", accounts[bert.stripe_account_id]?.country === "BE");

// 3. Le cas signalé : compte belge inachevé, la photographe est en France.
const chloe = { id: "p3", email: "chloe@test.invalid", stripe_account_id: "" };
await connectStripe(req({ country: "BE" }), env(chloe), chloe);
const oldId = chloe.stripe_account_id;
calls = [];
r = await ret(await connectStripe(req({ country: "FR" }), env(chloe), chloe));
check("compte inachevé dans le mauvais pays : supprimé puis recréé en France",
      r.status === 200 && chloe.stripe_account_id !== oldId && !accounts[oldId] && accounts[chloe.stripe_account_id]?.country === "FR" && calls.includes(`DELETE /v1/accounts/${oldId}`),
      calls.join(" · "));
const status = await ret(await refreshStripeStatus(null, env(chloe), chloe));
check("statut : le pays réel du compte est renvoyé (menu de l'écran Facturation)", status.body.country === "FR" && status.body.connected === true);

// 4. Même pays : on reprend le compte existant, sans rien recréer.
calls = [];
const sameId = chloe.stripe_account_id;
await connectStripe(req({ country: "FR" }), env(chloe), chloe);
check("même pays : le compte existant est repris", chloe.stripe_account_id === sameId && !calls.some((c) => c.startsWith("DELETE") || c === "POST /v1/accounts"), calls.join(" · "));

// 5. Compte actif : il ne change jamais de pays.
accounts[sameId].charges_enabled = true;
calls = [];
r = await ret(await connectStripe(req({ country: "BE" }), env(chloe), chloe));
check("compte actif : changement de pays refusé, rien n'est supprimé", r.status === 409 && /déjà actif/.test(r.body.error) && accounts[sameId] && !calls.some((c) => c.startsWith("DELETE")), r.body.error);

// 6. Pays inconnu.
r = await ret(await connectStripe(req({ country: "US" }), env(anna), anna));
check("pays non proposé : refusé", r.status === 400 && /Pays non pris en charge/.test(r.body.error), r.body.error);

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);
