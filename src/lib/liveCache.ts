import { useLiveQuery } from 'dexie-react-hooks';

/**
 * O último resultado de cada tela, guardado enquanto o app está aberto. Ao voltar para uma tela, ela
 * aparece na hora com o que mostrava antes e o banco do celular atualiza logo depois. Sem isto a tela
 * ficava vazia (preta) por um instante a cada troca, enquanto o banco respondia, e o app parecia piscar.
 */
const last = new Map<string, unknown>();

/** Igual ao useLiveQuery, mas já começa com o último resultado guardado em `key`, se houver. */
export function useCachedLiveQuery<T>(key: string, querier: () => Promise<T>, deps: unknown[]): T | undefined {
  const value = useLiveQuery(querier, deps, last.get(key) as T | undefined);
  if (value !== undefined) last.set(key, value);
  return value;
}

/** Busca e guarda o resultado de uma tela antes de ela abrir pela primeira vez. */
export async function primeLiveQuery<T>(key: string, querier: () => Promise<T>): Promise<T | undefined> {
  if (last.has(key)) return last.get(key) as T;
  try {
    const value = await querier();
    if (!last.has(key)) last.set(key, value);
    return value;
  } catch {
    // A tela busca de novo quando abrir.
    return undefined;
  }
}
