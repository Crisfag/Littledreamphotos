// Prévient les moteurs qui suivent IndexNow (Bing, Yandex, Seznam, Naver…)
// que les pages du site ont changé : toutes les adresses de sitemap.xml
// partent en un seul appel. À lancer après chaque mise en ligne du site
// (fusion sur main, quelques minutes plus tard) :
//
//   node tools/indexnow.mjs              (depuis galerie/)
//
// La clé n'est pas un secret : le protocole la publie dans
// https://www.holypixx.com/<clé>.txt, qui prouve que le site est à nous.
// Google ne suit pas IndexNow : pour lui, c'est la Search Console.
const KEY = "294a7a29163bc17ea02c0cb78e2a830e";
const HOST = "www.holypixx.com";

const sitemap = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const proof = await fetch(`https://${HOST}/${KEY}.txt`);
if (!proof.ok || (await proof.text()).trim() !== KEY) {
  console.error("La clé n'est pas encore en ligne (${KEY}.txt) : attendez la mise en ligne du site, puis relancez.");
  process.exit(1);
}
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
});
// 200 : reçu ; 202 : reçu, clé en cours de vérification.
console.log(`IndexNow : ${res.status} pour ${urlList.length} adresses`);
if (res.status >= 300) process.exit(1);
