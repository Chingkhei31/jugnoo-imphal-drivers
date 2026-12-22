# Jugnoo Imphal – Driver Management

Staff web app for Jugnoo Imphal driver records, office visits, bans, unbans and documents.

- The website (this repository) only holds the pages and code. It contains no driver or staff data and no Google keys or tokens.
- All records are kept in a private Google Sheets database in the owner's Google Drive, and all uploaded photos, videos, PDFs and documents are kept in private Google Drive folders organised by category, Driver ID and document type.
- A private Google Apps Script backend sits between the website and Google Drive. It checks each staff member's own sign-in and role on every request, and streams files only to signed-in staff. Nothing in Drive is shared publicly.
- A full copy of the database spreadsheet is saved in Drive every night.

`config.js` holds the backend's web app address. It is safe to publish: the backend refuses every request that does not carry a valid staff sign-in.
