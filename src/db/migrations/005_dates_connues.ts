export const migration005 = `
ALTER TABLE stock_items ADD COLUMN date_peremption_connue TEXT;
PRAGMA user_version = 5;
`;
