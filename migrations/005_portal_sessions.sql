-- Owner sessions now live in the directory and POS tokens carry the tenant route.
-- Release terminal slots held by sessions issued by the old single-tenant portal.
DELETE FROM sessions;
