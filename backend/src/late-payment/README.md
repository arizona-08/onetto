# Pénalités B2B en France

## Installation

Depuis le dossier `backend`, vérifier la base cible et les migrations en attente, puis procéder sur l’environnement prévu.

```sh
npx prisma migrate status
npx prisma migrate deploy
npx prisma generate
npm run build
npm test -- --runInBand late-payment
```

La migration `20261223090000_late_payment` ajoute des champs facultatifs et les tables LateRate et LateEvent. Elle ne modifie aucun document existant. Les anciennes factures sans conditions figées restent visibles avec une indication de vérification. Il n’y a pas de rattrapage automatique ni de réédition. Déployer la migration avant le code qui lit les nouveaux champs.

## Taux

Au début de chaque semestre, relever le taux des opérations principales de refinancement sur le [site de la BCE](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html) à la date du 1er janvier ou du 1er juillet et le taux légal pour les autres cas que les créanciers particuliers dans l’arrêté du semestre. Conserver les liens officiels. Les deux lignes 2026 sont fournies dans [rates.sql](rates/rates.sql).

Ajouter une ligne datée du premier jour du semestre à ce fichier, avec les taux en points de base, sans ajouter la majoration ni multiplier le taux légal. Par exemple 2,40 % donne 240. Depuis le dossier backend, exécuter :

```sh
npx prisma db execute --file src/late-payment/rates/rates.sql
```

Contrôler la ligne insérée dans LateRate. La clé primaire et ON CONFLICT DO NOTHING rendent la commande rejouable. Toute correction d’une ligne existante nécessite une intervention distincte avec revue des réclamations concernées. Le moteur refuse une période inconnue ou un taux personnalisé sous le plancher. Un taux manquant n’est jamais extrapolé.

## Fonctionnement

- Company.lateCustomBps nul signifie BCE + 10 points. Une valeur entière fixe le taux personnalisé. La modification est réservée au propriétaire actif. Le plancher est vérifié lors de l’enregistrement, de l’émission à taux personnalisé et du calcul pour les semestres traversés.
- Document.lateTerms, lateBps, lateFee et lateDue mémorisent la règle, le taux, le forfait en centimes et l’échéance lors de l’émission. Un devis accepté prime sur la configuration ultérieure. Pour une nouvelle facture issue d’un devis ancien sans règle mémorisée, la formule indexée est utilisée. Contrôler les conventions antérieures avant émission.
- Les conditions sont reprises dans les aperçus, PDF et notes structurées. Les calculs ultérieurs restent séparés de la facture et des flux de paiement. La formule et les exemples du [Service public](https://entreprendre.service-public.gouv.fr/vosdroits/F23211) servent de référence pour le régime général. Vérifier les CGV, les cas particuliers et les procédures collectives avant réclamation.
- La date de référence est le jour civil à Paris. Les échéances et dates de prélèvement stockées comme dates calendaires sont lues au format AAAA-MM-JJ. Les flux du jour changent l’assiette du lendemain. Le jour du paiement tardif est inclus. L’assiette TTC est convertie avec Prisma.Decimal. La somme des produits centimes × points de base × jours est divisée par 3 650 000, avec arrondi commercial unique au centime. Un seul forfait de 4 000 centimes par facture, hors TVA. Aucun intérêt composé.
- Le calcul en lecture ne crée aucune écriture. La liste paginée charge les assiettes de sa page en lot et partage les taux. La recherche locale non paginée indique les décomptes existants, sans calcul de masse. Le détail est chargé à la demande.
- Les mouvements complémentaires PARTIAL et CREDIT ajustent uniquement le calcul. Ne pas saisir deux fois un même flux. Les règlements du principal enregistrés par le bouton historique prennent la date de saisie (manualPaidAt) ou la date de règlement manuel de l’étape. Pour les tentatives et échéances confirmées, effectiveDate reprend charge_date lorsque disponible. Pour une étape, la date provient de ContractStagePayment. L’absence de date fiable ou un paiement incertain bloque la réclamation. La réconciliation continue de passer par les mécanismes existants.
- LateEvent conserve les montants, auteur, date d’effet, motif, référence et version du calcul. Une réclamation fige les lignes du décompte utilisées pour produire le PDF à la demande. Les règlements des frais n’ont aucun effet sur le principal, l’avancement du projet, la TVA ou le mandat. Une correction par REVERSE conserve la ligne d’origine. Un écart historique entraîne une alerte et nécessite une régularisation manuelle.
- La transaction sérialisable verrouille le document et revalide les montants. La paire facture et révision est unique. Une confirmation obsolète ou concurrente impose une nouvelle lecture. L’email est une action explicite après réclamation. Un échec est enregistré et le même décompte peut être renvoyé. Une interruption entre validation SQL et remise SMTP reste à vérifier côté messagerie.

## API authentifiée

| Méthode | Route | Usage |
| --- | --- | --- |
| GET, PUT | /api/late-payment/settings/:id | Entreprise, avec bps entier ou null à l’écriture |
| GET | /api/late-payment/invoices/:id | Synthèse, périodes, historique, droits et révision |
| POST | /api/late-payment/invoices/:id | Action confirmée et révision fournie par la synthèse |
| GET | /api/late-payment/invoices/:id/:ref | PDF d’une réclamation de cette entreprise |

Le POST reçoit action, confirmed à true et revision. CLAIM réclame le complément calculé par le serveur. EMAIL reprend la référence d’une réclamation. SETTLE, PARTIAL et CREDIT demandent cents et day, avec method et note facultatifs. REVERSE cible une référence antérieure. WAIVE abandonne les frais restants et futurs, EXCLUDE bloque une facture hors régime. Les écritures sont réservées au propriétaire ou administrateur de l’entreprise active. La page publique sur lien valide reçoit seulement les décomptes réclamés et leur solde, sans les notes ni les estimations. Une facture d’étape sans lien public peut être accompagnée du décompte par email.

## Recette sur données de test

- [ ] Vérifier les droits de deux entreprises et d’un lecteur. Tester un taux au plancher et un point de base en dessous.
- [ ] Émettre une facture française B2B et contrôler aperçu, PDF, PMD et note Peppol. Modifier les réglages, puis vérifier que le PDF archivé et le devis accepté restent inchangés.
- [ ] Vérifier que les particuliers, organismes publics, brouillons, anciennes factures sans conditions et étapes non facturées ne permettent aucune réclamation.
- [ ] Contrôler J, J+1, 30 jours à 12 % sur 2 000 € (19,73 € et 40 €), versement partiel, échéancier et changement de semestre.
- [ ] Simuler paiement en cours, confirmation tardive datée avant l’échéance, échec, répétition, retour et réconciliation. Vérifier la date effective sur les moyens de paiement utilisés.
- [ ] Confirmer depuis deux sessions, télécharger, provoquer une erreur SMTP, renvoyer via messagerie de test et vérifier l’absence de deuxième créance.
- [ ] Saisir un règlement partiel, le corriger, solder puis tester la renonciation sur une autre facture. Vérifier que la facture et les prélèvements restent inchangés.
- [ ] Contrôler la liste, le suivi, le projet et la page publique à 320 px, sur tablette et sur ordinateur. Contrôler les données renvoyées, la navigation clavier et les liens expirés.

## Avant exploitation

Valider la qualification du régime privé français, la date juridique de règlement selon le moyen de paiement, le traitement des procédures collectives, les contrats anciens et la convention de calcul avec le conseil compétent. L’application ne consulte pas de registre externe pour qualifier ces situations. Aucun envoi automatique de décompte ni prélèvement de pénalités n’est prévu.
