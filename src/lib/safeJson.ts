/**
 * Faz o parse seguro de uma resposta HTTP garantindo que o conteúdo é JSON válido.
 * Evita `SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON`
 * quando o servidor retorna HTML (ex.: redirecionamento para /login, 404 ou página de erro).
 */
export async function safeResponseJson<T = any>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    const text = await res.text().catch(() => "");
    if (res.status === 401 || res.redirected || text.trimStart().startsWith("<")) {
      throw new Error(
        `Sessão expirada ou servidor reiniciado (HTTP ${res.status}). Recarregue a página e faça login novamente.`
      );
    }
    throw new Error(`Resposta inválida do servidor (HTTP ${res.status}).`);
  }
  return res.json() as Promise<T>;
}
