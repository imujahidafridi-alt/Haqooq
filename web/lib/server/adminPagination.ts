import type { CollectionReference, Query, QueryDocumentSnapshot } from 'firebase-admin/firestore';

export const ADMIN_PAGE_SIZE = 50;

export async function getAdminPage(
  collection: CollectionReference,
  baseQuery: Query,
  cursor: string | null,
  search: string,
  matchesSearch: (document: QueryDocumentSnapshot, term: string) => boolean,
  pageSize = ADMIN_PAGE_SIZE
) {
  if (cursor && (cursor.includes('/') || cursor.length > 300)) throw new Error('Invalid page.');
  const previous = cursor ? await collection.doc(cursor).get() : null;
  if (cursor && !previous?.exists) throw new Error('The previous page is no longer available. Refresh the list.');

  let query = previous ? baseQuery.startAfter(previous) : baseQuery;
  const term = search.trim().toLocaleLowerCase();
  if (!term) {
    const snapshot = await query.limit(pageSize + 1).get();
    const documents = snapshot.docs.slice(0, pageSize);
    return {
      documents,
      nextCursor: snapshot.docs.length > pageSize ? documents[documents.length - 1]?.id || null : null,
    };
  }

  const documents: QueryDocumentSnapshot[] = [];
  let nextCursor: string | null = null;
  while (!nextCursor) {
    const snapshot = await query.limit(200).get();
    if (snapshot.empty) break;
    for (const document of snapshot.docs) {
      if (!matchesSearch(document, term)) continue;
      if (documents.length === pageSize) {
        nextCursor = documents[documents.length - 1].id;
        break;
      }
      documents.push(document);
    }
    if (nextCursor || snapshot.size < 200) break;
    query = baseQuery.startAfter(snapshot.docs[snapshot.docs.length - 1]);
  }

  return { documents, nextCursor };
}

export function getPageParams(request: Request) {
  const params = new URL(request.url).searchParams;
  const cursor = params.get('cursor');
  const search = (params.get('q') || '').trim();
  if (search.length > 150) throw new Error('Search must be 150 characters or fewer.');
  return { cursor, search };
}
