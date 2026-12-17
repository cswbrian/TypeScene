# 字景 / TypeScene — Product & MVP Specification

**Working name:** 字景 / TypeScene
**Tagline:** Every character has a story.
**Product descriptor:** A community-powered visual archive of Chinese typography.
**Document status:** MVP specification — working draft
**Primary objective:** Build a low-cost, community-powered archive of Traditional Chinese typography found in everyday environments around the world.

---

## 1. Product Vision

字景 (TypeScene) is a visual archive and discovery platform for Chinese typography found in everyday life.

It documents how Chinese characters appear in the real world: street signs, shopfronts, posters, packaging, advertisements, handwritten signs, historical objects and other visual artefacts.

The platform combines four ideas:

1. **Contribute** — People upload photographs of Chinese typography.
2. **Extract** — Characters are identified and extracted from photographs.
3. **Discover** — Visitors explore photographs, individual glyphs and their visual variations.
4. **Preserve** — The archive documents and preserves everyday Chinese visual culture.

The platform is intended for a worldwide audience, including people interested in typography, design, photography, Chinese culture, language and visual history.

### Target audiences

- Typography and graphic design enthusiasts
- Photographers and urban explorers
- Cultural researchers and historians
- Chinese language and cultural communities
- Designers looking for visual inspiration

---

## 2. Product Decisions

| Area                      | Decision                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| Product identity          | Cultural archive + visual discovery platform + searchable typography database + community   |
| Geographic scope          | Worldwide                                                                                   |
| Initial content           | Seeded with the founder's own photographs                                                   |
| Content model             | Both original photographs and individual glyphs                                             |
| Language scope            | Traditional Chinese first; allow Simplified Chinese and variants                            |
| Upload workflow           | AI-assisted recognition followed by human review                                            |
| Upload account            | Required                                                                                    |
| Public browsing           | No account required                                                                         |
| Homepage                  | Gallery-first                                                                               |
| Discovery                 | Gallery, glyph explorer, map and text search                                                |
| Community                 | Bookmarks, personal collections and correction suggestions                                  |
| Likes/comments/following  | Not part of MVP                                                                             |
| Archive access            | Public                                                                                      |
| Image reuse               | Open reuse is the intended direction, subject to explicit licensing and rights confirmation |
| Visual identity           | Contemporary museum meets experimental editorial design                                     |
| Infrastructure preference | AWS or Cloudflare; Cloudflare preferred for the initial low-cost MVP                        |
| Budget                    | As close to zero as possible                                                                |

---

## 3. Brand and Visual Direction

### Working brand

**字景 / TypeScene**

The name combines:

- 字 — Chinese characters and typography
- 景 — scenery, visual environment and things worth observing
- TypeScene — a landscape of individual glyphs and typographic specimens

**Tagline:** Every character has a story.

Alternative working names:

- 字跡 / Glyphtrace
- 字遊 / Typewander
- 字集 / Glyphcollective
- 字拾 / Glyphsnap

The name is not yet confirmed for domain or trademark availability.

### Visual direction: Contemporary Museum × Experimental Editorial

The website should feel like a modern cultural institution, not an old-fashioned archive.

**Landing page**

- Colourful and visually experimental
- Large typography and strong image compositions
- Asymmetric or editorial layouts
- Gallery-led presentation
- Bold use of photographs

**Archive pages**

- Clean and structured grids
- Contemporary neutral backgrounds
- Clear metadata and navigation
- Strong emphasis on the photographs

**Glyph explorer**

- Individual characters presented as visual specimens
- Minimal distractions
- Multiple visual examples of the same character

**Avoid**

- Warm ivory or aged-paper backgrounds
- Sepia effects
- Distressed textures
- Artificially aged or historical-looking interfaces

Suggested palette: ink black, neutral backgrounds, vermilion, ochre, muted green and cobalt. Use colour as accents rather than making every page colourful.

---

## 4. Content Scope

### Geographic coverage

Worldwide from the beginning.

Potential sources include:

- Hong Kong
- Taiwan
- Macau
- Singapore
- Malaysia
- Overseas Chinese communities
- Chinatowns and Chinese cultural districts around the world

Hong Kong may be an important initial source of photographs, but the brand should not be restricted to Hong Kong.

### Character coverage

**Primary:** Traditional Chinese.

**Also allow:**

- Simplified Chinese
- Historical character forms
- Regional character variants
- Cantonese-specific characters
- Visually or culturally significant forms

Do not automatically convert Simplified Chinese into Traditional Chinese. Preserve the original recognised character and optionally associate an equivalent character as a search alias.

Japanese Kanji and Korean Hanja are outside the initial scope.

### Photograph categories

Suggested initial categories:

- Shop signs and storefronts
- Street signs and public signage
- Posters and advertisements
- Packaging and labels
- Hand-painted lettering
- Handwriting
- Historical objects and documents
- Other / uncategorised

Categories should be editable and expandable.

---

## 5. Core Content Model

The archive has two connected levels:

### A. Photograph — the original artefact

A photograph records the real-world object or environment containing Chinese typography.

Suggested metadata:

- Photograph ID
- Original image
- Thumbnail
- Contributor
- Country and city
- GPS coordinates
- Manually corrected location
- Date photographed, if known
- Category
- Description
- Licence
- Publication status
- Upload date

### B. Glyph — the individual character

A glyph is an individual character extracted from a photograph.

Each photograph can contain multiple glyphs. The same glyph can appear in many photographs.

For each glyph occurrence, retain:

- Original recognised character
- Normalised/search alias, if applicable
- Source photograph
- Bounding-box coordinates
- Cropped glyph image
- OCR confidence
- Recognition status
- Correction history

**Important relationship:**

One photograph → many glyph occurrences
One glyph → many photograph occurrences

This makes it possible to search for a character such as 龍 and discover how it appears across different signs, locations, styles and periods.

The original photograph must always remain accessible as the source context for each glyph.

---

## 6. MVP Features

### Phase 1 — Founding Archive

The initial release should focus on a useful, visually compelling public archive.

**Public experience**

- Gallery homepage
- Photograph detail page
- Text search
- Basic category filtering
- Basic location filtering
- Extracted text display
- Public browsing without registration

**Contribution**

- User registration and login
- Photograph upload
- AI/OCR suggestions
- Contributor review and correction
- Submission status
- Admin approval before publication

**Personal features**

- Bookmark photographs
- Bookmark glyphs
- Create personal collections
- Suggest corrections

**Administration**

- Review submitted photographs
- Approve or reject submissions
- Review OCR results
- Approve corrections
- Manage categories and metadata
- Manage copyright and licensing information

### Phase 2 — Better Discovery

- Interactive map
- Dedicated glyph explorer
- Compare examples of the same character
- Advanced search and filters
- Contributor profiles
- Shareable public collections

### Phase 3 — Advanced Archive

- Visual similarity search
- AI-assisted typographic style classification
- Duplicate detection
- Historical and regional glyph relationships
- Public API
- Open data export where licensing permits

Do not build Phase 2 or Phase 3 features before the core archive and contribution workflow are reliable.

---

## 7. Main Website Structure

### Public navigation

- Explore
- Glyphs
- Map
- Collections

### Contributor area

- Upload
- My Contributions
- My Bookmarks
- My Collections
- Suggested Corrections
- Account Settings

### Administration

- Submission Review
- OCR Review
- Correction Approval
- User Management
- Category Management
- Licensing and Rights Review

---

## 8. Main User Journeys

### Journey A — Discover

1. Visitor opens the homepage.
2. Visitor browses the photograph gallery.
3. Visitor opens a photograph.
4. Visitor sees its location, category and extracted text.
5. Visitor selects a character.
6. Visitor discovers other examples of that character.

### Journey B — Contribute

1. User registers or logs in.
2. User uploads a photograph.
3. System generates OCR and metadata suggestions.
4. Contributor reviews and corrects the suggestions.
5. Contributor submits the photograph.
6. Admin reviews and approves the submission.
7. Photograph and glyph occurrences become publicly searchable.

### Journey C — Explore a Glyph

1. Visitor searches for a character such as 龍.
2. System displays matching glyph occurrences.
3. Visitor compares the different visual specimens.
4. Visitor opens an occurrence to see its original photograph and context.

### Journey D — Curate a Personal Archive

1. Registered user bookmarks a photograph or glyph.
2. User creates a personal collection.
3. User adds and organises saved items.
4. User can revisit the collection.

---

## 9. Technical Architecture

### Preferred approach: Cloudflare-first

The priority is to minimise recurring costs, operational complexity and infrastructure maintenance.

| Layer            | Recommended technology                   | Purpose                                          |
| ---------------- | ---------------------------------------- | ------------------------------------------------ |
| Frontend         | Next.js or React                         | Website and user interface                       |
| Static hosting   | Cloudflare Pages / Workers Static Assets | Host the frontend                                |
| Backend API      | Cloudflare Workers                       | API endpoints and business logic                 |
| Database         | Cloudflare D1                            | Users, photographs, glyphs and metadata          |
| Image storage    | Cloudflare R2                            | Original photographs, thumbnails and glyph crops |
| Authentication   | Lightweight OAuth-based authentication   | User accounts                                    |
| OCR              | Local/open-source OCR initially          | Character extraction                             |
| Image processing | Local batch scripts initially            | Generate thumbnails and glyph crops              |
| Source control   | GitHub                                   | Code repository                                  |
| Domain           | Custom domain, optional initially        | Public website address                           |

### Why Cloudflare?

- Static hosting and serverless API capabilities
- D1 provides a relational SQL database
- R2 provides object storage without conventional egress charges
- No server to maintain
- Suitable for an archive of approximately 500–5,000 photographs
- Free allowances make it practical for an early MVP

### Important free-tier considerations

The free tier is not unlimited.

Indicative Cloudflare free allowances at the time of this specification:

- Workers: 100,000 requests per day
- D1: 5 GB total storage, 5 million rows read per day and 100,000 rows written per day
- R2: 10 GB storage, 1 million Class A operations and 10 million Class B operations per month

Check the official pricing pages before launch because limits and pricing can change.

### Why not AWS initially?

AWS is a strong alternative, particularly if the project later needs deeper integration with AWS services.

However, a new AWS account's free offers depend on its account plan. Some familiar services, including S3, are not necessarily permanently free. Usage beyond free allowances can generate charges.

For this project, Cloudflare is the simpler starting point. AWS remains a valid future migration or alternative architecture.

---

## 10. OCR and AI Processing

### Initial workflow

Photograph upload (or local seed batch)
→ **Vision LLM focus** (OpenRouter; default Gemini Flash) — primary/secondary/other groups + style
→ OCR processing as box / crop helper and fallback
→ Glyph **candidate** extraction (crop + guessed character + scores)
→ Heuristic ranking / suggested include
→ **Human glyph review** (edit character, include or exclude)
→ Metadata suggestions
→ Contributor / admin review of the photograph
→ Publication (only **included** glyphs become public occurrences)

### Glyph candidate review (core product rule)

OCR must not silently decide which characters enter the archive.

For each photograph, the system produces a **reviewable list of findings**. Each finding is a cropped image plus a guessed character (and supporting scores). A human then:

1. Sees every useful candidate crop (and can dismiss noise).
2. Edits the recognised character when OCR is wrong (e.g. `楼` → `樓`) without erasing the raw OCR value.
3. Chooses whether that crop is **included** as a scanned glyph from this photograph.

**Focus is human-led.** Machine heuristics only suggest priority via **spatial clusters** (not raw single-glyph area), for example:

- Primary: the dominant glyph cluster (e.g. 香美港專; 增龍會館; large stone 聯英行).
- Secondary: the next intentional cluster (e.g. 增進同人福; 三/樓).
- Noise / opt-in: fine print, peripheral signs, low-confidence finds — kept visible to dismiss, not deleted.

Auto-include is allowed only when one cluster is clearly dominant; otherwise the human opts in. Vision focus and OCR geometry are both **suggestions**. An upper-band OCR second pass may improve façade box recall when the vision model gives text without tight boxes.

The same contract applies to the local seed pipeline and to a future in-browser “live” review after upload.

### Initial implementation

**Vision-first for focus:** call OpenRouter with a multimodal model (default `google/gemini-2.5-flash`; benchmark against one Qwen VL such as `qwen/qwen2.5-vl-72b-instruct`). Store suggestions only (`identify` / bench under `tools/ocr-pipeline`). Never auto-convert Traditional ↔ Simplified.

**OCR helper:** PaddleOCR still produces local boxes/crops and a fallback when vision is unavailable.

For seed preparation:

- Run vision identify + OCR locally; emit **candidates**, not final archive rows.
- Allow manual correction and include/exclude through a review step (local first; website later).
- Store raw OCR / vision output separately from approved text and inclusion decisions.
- Do not invent per-character boxes by naïvely slicing multi-character lines; prefer model boxes, true single-character detections, or leave multi-character lines as text context until reviewed.

Heavy models stay off Cloudflare Workers (batch / async later).

### Machine suggestions vs human decisions

| Layer | Role |
| --- | --- |
| Vision focus (OpenRouter) | Primary/secondary/other groups, style, suggested chars/boxes — suggestions only |
| Raw OCR | Detection boxes, recognised strings, confidence — immutable audit trail |
| Heuristic rank / suggested include | Cluster dominance, confidence floor — never auto-publish |
| Human review | Edited character, include/exclude, optional focus notes |
| Published glyph occurrence | Only included + approved findings |

Optional LLM enrichment (category, description, location) may write **suggestions only**. It must not overwrite raw OCR, human metadata, crop geometry, or inclusion decisions.

### Future processing

A later version can introduce an asynchronous OCR pipeline using a queue and a dedicated processing environment, feeding the **same candidate → review → publish** UI.

Potential AI-assisted metadata:

- Character recognition
- Text extraction
- Bounding-box coordinates
- Category suggestions
- Location suggestions
- Description suggestions
- Suggested include / focus rank for glyph candidates

AI-generated information must remain a suggestion until reviewed.

### Data integrity

Keep separate records for:

- Raw OCR output
- Glyph candidates (crop + guess + scores)
- Contributor corrections and include/exclude decisions
- Admin-approved text and published glyph occurrences
- Final published photograph metadata

Retain correction history so the archive can track how a character or description was interpreted and changed.

---

## 11. Database Design

Suggested initial tables:

| Table             | Purpose                                    |
| ----------------- | ------------------------------------------ |
| USERS             | User accounts and contributor information  |
| PHOTOS            | Original photographs and metadata          |
| GLYPHS            | Unique Chinese characters and aliases      |
| GLYPH_OCCURRENCES | Each occurrence of a glyph in a photograph |
| COLLECTIONS       | User-created collections                   |
| COLLECTION_ITEMS  | Items belonging to collections             |
| BOOKMARKS         | Saved photographs and glyphs               |
| CORRECTIONS       | Suggested and approved corrections         |
| CATEGORIES        | Photograph categories                      |
| LICENCES          | Reuse and attribution information          |

### Key design principles

- Use relational relationships between photographs and glyphs.
- Preserve the original image.
- Store image files in R2, not directly in the database.
- Store image paths and metadata in D1.
- Preserve original character recognition.
- Support manual location correction.
- Record publication and moderation status.
- Keep OCR, contributor and approved data separate.

---

## 12. Founding Collection and Launch Strategy

The initial collection will be seeded with the founder's own photographs.

### Recommended launch target

- Prepare around 100–200 photographs.
- Launch publicly once approximately 50–100 photographs are curated and ready.
- Continue adding photographs after launch.

### Content selection

Prioritise:

- Visual diversity
- Different sign-making styles
- Different categories
- Different locations
- Distinctive or unusual characters
- Strong photographs with clear visual context

Do not wait until all photographs have complete metadata before launching. Publish a smaller, well-curated collection and improve it progressively.

### Suggested initial workflow

1. Select the best photographs.
2. Organise photographs into folders.
3. Record basic location and category.
4. Run batch OCR.
5. Correct important recognition errors.
6. Generate thumbnails and glyph crops.
7. Import approved records into the archive.
8. Review the public gallery before launch.

### Community launch

After the founding archive is available:

- Add a clear contribution invitation.
- Open registration and submissions.
- Require contributors to review AI-generated information.
- Moderate submissions before public publication.

---

## 13. Copyright and Licensing

The archive should be publicly accessible, with open reuse as the intended direction.

However, permission to upload a photograph does not automatically mean every depicted work is free of copyright restrictions.

The submission process should distinguish:

- The contributor's rights in the photograph
- Rights in the depicted sign, poster, packaging or artwork
- Any applicable third-party rights

Potential licence options:

- CC BY 4.0
- CC BY-NC 4.0
- All Rights Reserved

Require contributors to confirm that they have the right to submit the photograph and select an applicable reuse licence.

Display attribution and licence information on photograph detail pages.

Final licence wording and policy should be reviewed before public launch.

---

## 14. Main Screens for the MVP

### 1. Homepage

- Experimental editorial layout
- Colourful photograph gallery
- Prominent search
- Featured photographs
- Introduction to the archive
- Contribution invitation

### 2. Photograph Detail

- Original photograph
- Extracted text
- Individual glyph links
- Location and category
- Contributor attribution
- Licence information

### 3. Glyph Detail

- Large character specimen
- Matching photograph occurrences
- Visual comparison
- Links to original photographs

### 4. Upload and Review

- Photograph upload
- OCR suggestions
- Editable text
- Location and category fields
- Licence confirmation
- Submission status

### 5. My Archive

- Bookmarks
- Personal collections
- Contributions
- Suggested corrections

The interactive map can be introduced after the first release.

---

## 15. Cost Strategy

**Target: as close to US$0/month as practical.**

Cost-control principles:

- Prefer free-tier services.
- Use static hosting where possible.
- Store photographs in R2.
- Keep database records compact.
- Generate thumbnails locally.
- Avoid paid OCR APIs during the initial stage.
- Avoid unnecessary third-party services.
- Monitor storage and request limits.
- Configure billing alerts where available.
- Keep original photographs backed up independently.

Potential unavoidable expenses:

- Custom domain registration
- Email delivery for account verification or notifications, if required
- Paid infrastructure if usage exceeds free limits

A zero-cost launch is a target, not a guarantee. Actual cost depends on storage, image traffic, account features and usage.

---

## 16. Implementation Roadmap

### Step 1 — Foundation

- Confirm brand direction.
- Create GitHub repository.
- Set up Cloudflare project.
- Create D1 database.
- Create R2 bucket.
- Define database schema.

### Step 2 — Public Archive

- Build homepage gallery.
- Build photograph detail page.
- Add search and basic filters.
- Add responsive layouts.

### Step 3 — User Accounts and Upload

- Implement registration and login.
- Build upload workflow.
- Store images in R2.
- Store metadata in D1.
- Add submission status and moderation.

### Step 4 — OCR and Glyph Extraction

- Prepare local OCR pipeline.
- Extract Traditional Chinese text.
- Generate glyph occurrence records.
- Build contributor correction interface.
- Build admin review interface.

### Step 5 — Personal Features

- Bookmarks
- Personal collections
- Suggested corrections

### Step 6 — Founding Collection and Launch

- Import the first 50–100 curated photographs.
- Test search and glyph relationships.
- Test upload and moderation.
- Review copyright and licensing.
- Launch publicly.

### Indicative development estimate

Approximately 7–9 weeks for one developer, depending on implementation experience and the amount of manual content preparation.

---

## 17. MVP Success Criteria

The first release should be considered successful when:

- Visitors can browse the archive without registering.
- Visitors can search for Chinese characters.
- Each photograph has useful metadata and a detail page.
- Individual glyphs link back to their source photographs.
- Registered users can upload photographs.
- Contributors can correct OCR suggestions.
- Admins can review and publish submissions.
- Users can bookmark photographs and glyphs.
- Users can create personal collections.
- The archive can operate within the intended free-tier budget at its initial scale.

---

## 18. Open Decisions

These points still need confirmation before implementation is finalised:

1. **Founding collection geography:** Where are most of the founder's existing photographs from?
2. **Brand confirmation:** Is 字景 / TypeScene the preferred final name?
3. **Domain:** Which domain extension should be pursued, subject to availability?
4. **Licensing:** Which default reuse licence should contributors select?
5. **Authentication:** Which login methods should be supported initially?
6. **Launch content:** Which 50–100 photographs should be selected for the first public release?

---

## 19. Technical References

Official documentation and pricing references:

- Cloudflare Workers limits: [https://developers.cloudflare.com/workers/platform/limits/](https://developers.cloudflare.com/workers/platform/limits/)
- Cloudflare D1 pricing: [https://developers.cloudflare.com/d1/platform/pricing/](https://developers.cloudflare.com/d1/platform/pricing/)
- Cloudflare R2 pricing: [https://developers.cloudflare.com/r2/pricing/](https://developers.cloudflare.com/r2/pricing/)
- Cloudflare Pages: [https://developers.cloudflare.com/pages/](https://developers.cloudflare.com/pages/)
- Cloudflare Workers: [https://developers.cloudflare.com/workers/](https://developers.cloudflare.com/workers/)
- Cloudflare D1: [https://developers.cloudflare.com/d1/](https://developers.cloudflare.com/d1/)
- Cloudflare R2: [https://developers.cloudflare.com/r2/](https://developers.cloudflare.com/r2/)
- AWS Free Tier: [https://aws.amazon.com/free/](https://aws.amazon.com/free/)
- AWS Free Tier documentation: [https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html)
- PaddleOCR: [https://github.com/PaddlePaddle/PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)
- Creative Commons licences: [https://creativecommons.org/share-your-work/cclicenses/](https://creativecommons.org/share-your-work/cclicenses/)

---

**Product principle:** Build a beautiful, searchable archive first. Make contributing easy, preserve the original visual context, and introduce advanced AI discovery only when the collection has enough depth to benefit from it.
