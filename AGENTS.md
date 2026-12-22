# Backend agent instructions

## Stack and runtime
- NestJS + TypeScript API.
- Prisma ORM with PostgreSQL (Neon initially).
- Redis + BullMQ for asynchronous upload processing.
- Docker Compose starts API, worker and Redis. PostgreSQL is external (Neon); set DATABASE_URL.
- PDF text extraction uses pdfjs-dist. Excel parsing uses xlsx. No OCR service or OCR dependency.

## Product domain
Multi-tenant ecommerce return-risk system. Marketplace is selected by seller during upload: MEESHO, FLIPKART or AMAZON.
Only CUSTOMER_RETURN counts as a returned order. RTO is intentionally excluded from return-risk metrics.

## Four workflows
1. New return Excel: look up each sub-order ID in orders. If found, create order_returned_buyers relation/profile; otherwise insert unmatched_returned_order.
2. New daily order-label PDF: extract orders and save to orders. Screen buyer name/address against returned-buyer history and return matched profiles only. The starter exposes screening endpoint separately; wire automatic screening event/results as a next implementation task.
3. Historical order-label PDF: insert/upsert orders, then reconcile matching unmatched_returned_order rows and create returned-buyer links.
4. Historical return Excel: same return import behavior as workflow 1; unmatched sub-order IDs remain pending and reconcile when historical labels arrive.

## Data model
- Tenant, User, Order, OrderReturnedBuyer, UnmatchedReturnedOrder, ImportBatch.
- Every query must include tenantId. Never accept tenantId from request body as authorization.
- Unique key: tenantId + marketplace + subOrderId prevents duplicate orders and return rows.
- OrderReturnedBuyer stores buyer snapshot fields for fast matching, but Order relation remains the source of order details.
- Buyer name and address may independently match; don't require both to match.

## Processing rules
- Upload endpoint accepts PDF for ORDER_LABELS and XLS/XLSX for RETURN_EXCEL.
- Worker processes batches asynchronously via BullMQ.
- Make handlers idempotent; BullMQ jobs may retry and duplicate delivery must not duplicate rows.
- Use bounded worker concurrency and chunk large PDFs (target 100 labels/pages per chunk in production).
- Never send file bytes through Redis. Store file locally for development or use GCS adapter in production.
- PDF parsing is text-only. No OCR. Empty/unusable text should be marked as extraction failure/manual review, not silently treated as a valid order.
- Marketplace parser currently uses placeholder regexes. Do not claim production accuracy until tested against real Meesho, Flipkart and Amazon label samples.

## Required next engineering work before public production
- Implement authentication (JWT/session) and derive tenantId from authenticated membership; remove DEV_TENANT_ID.
- Implement GCS signed upload/download adapter and private bucket policies.
- Add proper marketplace-specific parsers with fixtures and tests.
- Add chunk-level records/progress, partial failure reporting and manual review.
- Fix buyer-profile aggregation so total orders count all orders belonging to the matched buyer identity, not only the linked returned order.
- Add robust fuzzy matching with PostgreSQL pg_trgm and explainable match reasons.
- Add automated tests, rate limits, audit logs, retention/deletion policy and backup/restore runbook.
- Validate Excel column aliases and date parsing for each marketplace.
- Add transactional reconciliation when historical orders arrive after returns.
