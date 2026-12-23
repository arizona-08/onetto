INSERT INTO "LateRate" ("semester","ecbBps","legalBps","ecbSource","legalSource") VALUES
('2026-01-01',215,262,'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html','https://www.legifrance.gouv.fr/loda/id/JORFTEXT000053165408'),
('2026-07-01',240,275,'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html','https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000054352292')
ON CONFLICT ("semester") DO NOTHING;
