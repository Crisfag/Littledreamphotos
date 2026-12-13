# Lokalo — location de matériel entre particuliers en Belgique

Plateforme complète : comptes, annonces avec photos, calendrier de disponibilités,
réservation à l'avance ou de dernière minute, promotions (manuelles, en un clic pour
demain, ou automatiques), messagerie par réservation, avis croisés. Site en FR / NL / EN.

Un seul Worker Cloudflare sert l'API (`src/`) et le site (`public/`), avec une base D1
et un espace R2 pour les photos.

## Fonctionnement

- **Annonce** : prix par jour (0 = prêt gratuit), caution, durée minimum, commune et code
  postal (la province se déduit du code postal), jusqu'à 8 photos.
- **Disponibilités** : le propriétaire touche les jours pour les bloquer ; les jours
  réservés se bloquent tout seuls.
- **Réservation** : demande validée par le propriétaire, ou confirmée tout de suite si
  « Réservation immédiate » est activée. Une demande pour aujourd'hui ou demain est
  marquée « Dernière minute ». Accepter une demande refuse les autres sur les mêmes jours.
- **Promotions** : sur une période ; en un clic depuis l'espace perso quand l'objet est
  libre demain et que personne ne l'a réservé (-10/-20/-30 %) ; ou automatique (remise
  appliquée toute seule aujourd'hui et demain si l'objet n'est pas loué).
  Les objets en promo apparaissent dans « Bons plans ».
- **Coordonnées** (téléphone, e-mail) : visibles seulement une fois la réservation confirmée.
- **Paiement** : de la main à la main pour l'instant (voir « Pour aller plus loin »).

## Tester en local

```
npm install
```
```
npm run db:local
```
```
npm run dev
```
Puis ouvrir http://localhost:8787. Le test complet (49 vérifications, crée des données de
démonstration) : `node scripts/smoke.mjs` dans un second terminal.

## Mise en ligne (une commande par bloc)

```
npx wrangler d1 create lokalo
```
Copier le `database_id` affiché dans `wrangler.toml`, puis :
```
npx wrangler r2 bucket create lokalo-photos
```
```
npm run db:remote
```
```
npm run deploy
```
Le site est alors en ligne sur `https://lokalo.<ton-compte>.workers.dev`. Pour un nom de
domaine à toi, ajoute-le dans Cloudflare → Workers → lokalo → Domaines.

## Pour aller plus loin

- Paiement en ligne et caution bloquée : Stripe Connect (Bancontact inclus).
- E-mails de notification (nouvelle demande, acceptation) : Resend ou Postmark.
- Recherche par distance (« à moins de 10 km ») avec les coordonnées des communes.
- Conditions générales et assurance : à faire valider avant l'ouverture au public.
