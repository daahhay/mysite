# Clinical Evidence

Clinical Evidence adds a bilingual clinical reference library to the medical section navigation. Explore cardiology and critical care landmark trials, clinical guidelines, and the weekly literature digest from `/evidence/`. The matching Russian routes begin with `/evidence/ru/`.

## Review the feature

From the website checkout, serve the development build locally:

```sh
python3 scripts/build_blog.py --preview
python3 -m http.server 8768 --bind 127.0.0.1 --directory _preview
```

Open [the preview library](http://127.0.0.1:8768/evidence/) and [the Russian preview](http://127.0.0.1:8768/evidence/ru/). The preview includes eight source-checked publications and two labeled demonstration issues drawn from historical publications. Preview routes add a noindex directive. The normal build excludes all draft, archived, and demonstration records and issues from its pages, search indexes, and sitemap.

The library has four-column desktop tables and stacked mobile rows. Topic and publication details expand in place. Search covers both bibliographic fields and clinical summaries. Filters, sorting and pagination can be shared via the URL. The digest offers a recent issue, a yearly archive, previous and next issue links, and search across issue contents. The normal build also provides an RSS feed in each language.

## Add a publication

1. Sign in to Pages CMS with the GitHub account that edits the website. Open **Clinical Evidence → Publications** on the branch you are editing. The review work uses **clinical-evidence-review**.
2. Set a permanent ID, such as `dapa-hf`. Fill the original title, author list, journal, publication date, and HTTPS source. Add the DOI or PMID when available.
3. Use **Collection membership** to choose where the publication appears. Select both trial collections to list the same record in cardiology and critical care. Specialties and clinical topics support filtering and grouping.
4. Enter a short overview and one item per finding. The optional emphasis field must match the text of that finding. Enter the clinical relevance separately and use the details fields for population, endpoints, follow-up, and applicability.
5. Add related publications and blog posts using the searchable references. Editors can also select publications from a blog entry. The website renders reciprocal links for visible records.
6. Save as a draft while reviewing. Build the preview from an up-to-date branch checkout to review the table and record page. When approved, set **Editorial verification** to **Verified against original sources**, turn off **Demonstration record (preview only)**, set **Editorial status** to **Published**, and save on **main**. The public page appears after the GitHub Pages build finishes.

The build checks DOI and PMID duplicates among the records it renders. The local preview checks drafts too, and the import tool checks both existing records and records in an import batch. If a publication already exists, add it to the relevant collections and issues using its existing record.

## Add a digest issue

1. Choose **Clinical Evidence → Weekly digest issues** and add a draft with a unique number, stable ID, date range and publication date.
2. Add the English and Russian titles and an optional introduction. Add issue sections and select existing publications in the order you want them shown. You can move entire sections in the editor.
3. Preview the issue, then publish it once its publication records are ready. Draft, archived, missing and demonstration records are skipped in the normal build. Review the issue again after taking any referenced publication out of circulation.

## Manage topics, languages and guidelines

- **Clinical topics and collections** have separate CMS collections. Give each a permanent ID and both language labels. Use display order for topic and collection order. A topic can appear in several collections.
- **Russian translation** stays inside the original record. Translate the overview, findings and clinical relevance, and publish the translation after reviewing it. The Russian interface labels entries that fall back to the English summary. DOI, PMID and original bibliographic fields are shared.
- **Guidelines** are publication records assigned to the Guidelines collection. Enter the issuing organizations, document type, official source and version. Select the status after checking the publisher and enter a status review date. Link a superseding document where applicable. Keep historical versions published with their status set appropriately if readers should still be able to access them.

## Import bibliographic metadata

The optional importer accepts an official DOI or PMID lookup, or a CSV or JSON file. Omit `--write` to inspect the proposed drafts first:

```sh
python3 scripts/import_evidence.py --doi YOUR_DOI
python3 scripts/import_evidence.py --pmid YOUR_PMID
python3 scripts/import_evidence.py --file publications.csv --write
```

Replace the example identifiers with those for publications absent from your checkout. The importer refuses duplicate DOIs and PMIDs. Import rows need a title and an HTTPS URL, DOI or PMID. Optional columns include ID, acronym, authors, journal, date, year and full-text URL. Use semicolons between CSV author names and an array for JSON authors. Review the imported metadata, fill missing values in the editor, and write and verify the scientific summary. The importer saves draft metadata only.

## Content storage and source files

The website uses GitHub Pages and the existing Python static build. Pages CMS manages JSON in GitHub through the existing GitHub authorization. The four entity types live under `content/evidence/`. Stable IDs reference shared records across collections, topics, issues, and blog posts. This adds a schema and content directories to the repository. No database or database migration is required.

| Change | Files |
|---|---|
| Created | `scripts/evidence_data.py`, `scripts/evidence_pages.py`, `scripts/import_evidence.py` |
| Created | `evidence/evidence.css`, `evidence/evidence.js`, `content/evidence/{collections,topics,publications,issues}/*.json` |
| Created | `tests/test_evidence.py`, `tests/test_import_evidence.py`, `EVIDENCE-GUIDE.md` |
| Modified | `.pages.yml`, `scripts/build_blog.py`, `index.html`, `main_ru.html`, `styles.css`, `blog/blog.css` |

Saved drafts are excluded from the generated site. The GitHub repository is public, so files committed to it, including draft text and editorial notes, are readable in the repository. Keep confidential material outside that repository.

## Verification and future work

Run the Python and calculator test suites and both build modes before merging:

```sh
python3 -m unittest discover -s tests
node tests/calculators.test.mjs
node tests/test_drug_dose.cjs
python3 scripts/build_blog.py
python3 scripts/build_blog.py --preview
```

The review passed 36 Python tests, the calculator and drug dose suites, and Pages CMS configuration validation. Browser checks covered desktop, 768 px tablet and 390 px mobile layouts, DOI search, filters and sorting after reload, keyboard expansion, language switching, issue navigation, and the links between CLASSIC and the VExUS article. The hosted Pages CMS review branch displayed the four collections and resolved existing publication references. A keyword edit to the DAPA-HF demonstration draft saved and persisted after a reload.

The weekly digest is editorially maintained. Imported bibliographic data enters the workflow as drafts. For a substantially larger catalog, measure search-index transfer size on mobile and split the index by collection if needed. A private hosted editorial preview would let editors review their draft changes without building a local checkout.
