import { collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { catalogId, normalizeSkillCatalogUrl } from './skillCatalog';

export interface SharedSkillCatalog {
  id: string;
  url: string;
  ownerId: string;
}

export async function listSkillCatalogs(): Promise<SharedSkillCatalog[]> {
  const snapshot = await getDocs(query(collection(db, 'skillCatalogs'), where('visibility', '==', 'public'), limit(201)));
  if (snapshot.size > 200) throw new Error('More than 200 skill catalogs exist; the list cannot be displayed safely.');
  return snapshot.docs.map((entry) => {
    const data = entry.data();
    if (typeof data.url !== 'string' || typeof data.ownerId !== 'string') {
      throw new Error(`Invalid skill catalog record: ${entry.id}.`);
    }
    return { id: entry.id, url: normalizeSkillCatalogUrl(data.url), ownerId: data.ownerId };
  }).sort((a, b) => a.url.localeCompare(b.url));
}

export async function addSkillCatalog(rawUrl: string, ownerId: string): Promise<SharedSkillCatalog> {
  const url = normalizeSkillCatalogUrl(rawUrl);
  const id = `catalog-${await catalogId(url)}`;
  await setDoc(doc(db, 'skillCatalogs', id), {
    id, url, ownerId, visibility: 'public', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return { id, url, ownerId };
}

export async function deleteSkillCatalog(id: string): Promise<void> {
  await deleteDoc(doc(db, 'skillCatalogs', id));
}
