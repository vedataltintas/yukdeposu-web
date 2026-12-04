import { firestoreApiFetch } from './firestore-api';

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  return firestoreApiFetch<T>(path, options);
}
