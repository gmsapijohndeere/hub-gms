import { describe, expect, it } from "vitest";
import { MSG_CONVITE, MSG_CREDENCIAL, MSG_FORA_DO_AR, MSG_MUITAS_TENTATIVAS, mensagemLogin, respostaDeAcesso, servicoIndisponivel, temSessaoGuardada } from "./disponibilidade";

describe("banco fora do ar × erro da pessoa", () => {
  it("cota estourada, erro do servidor e falta de rede são queda do serviço", () => {
    expect(servicoIndisponivel({ status: 402, message: "exceed_egress_quota" })).toBe(true);
    expect(servicoIndisponivel({ status: 503 })).toBe(true);
    expect(servicoIndisponivel({ status: 540 })).toBe(true);
    expect(servicoIndisponivel({ status: 0, message: "TypeError: Failed to fetch" })).toBe(true);
    expect(servicoIndisponivel({ message: "NetworkError when attempting to fetch resource." })).toBe(true);
    expect(servicoIndisponivel({ name: "AuthRetryableFetchError", message: "{}" })).toBe(true);
    expect(servicoIndisponivel({ name: "AuthUnknownError", message: "Unexpected token '<'" })).toBe(true);
  });
  it("credencial errada, sem permissão e função ausente não são queda", () => {
    expect(servicoIndisponivel({ status: 400, code: "invalid_credentials" })).toBe(false);
    expect(servicoIndisponivel({ status: 401, message: "JWT expired" })).toBe(false);
    expect(servicoIndisponivel({ status: 404, code: "PGRST202" })).toBe(false);
    expect(servicoIndisponivel(null)).toBe(false);
  });
  it("mensagem de entrada", () => {
    expect(mensagemLogin(null)).toBeNull();
    expect(mensagemLogin({ status: 400, code: "invalid_credentials", message: "Invalid login credentials" })).toBe(MSG_CREDENCIAL);
    expect(mensagemLogin({ status: 402, message: "Payment Required" })).toBe(MSG_FORA_DO_AR);
    expect(mensagemLogin({ status: 429, code: "over_request_rate_limit" })).toBe(MSG_MUITAS_TENTATIVAS);
    expect(mensagemLogin({ status: 400, code: "email_not_confirmed" })).toBe(MSG_CONVITE);
  });
});

describe("sessão guardada durante a queda", () => {
  it("402 nas rotas de acesso vira 503; nas demais fica como veio", async () => {
    const auth = respostaDeAcesso("https://x.supabase.co/auth/v1/token?grant_type=refresh_token", new Response('{"message":"quota"}', { status: 402 }));
    expect(auth.status).toBe(503);
    expect(await auth.text()).toBe('{"message":"quota"}');
    expect(respostaDeAcesso("https://x.supabase.co/rest/v1/rpc/app_meu_papel", new Response("{}", { status: 402 })).status).toBe(402);
    expect(respostaDeAcesso("https://x.supabase.co/auth/v1/token", new Response("{}", { status: 200 })).status).toBe(200);
  });
  it("reconhece a sessão do Supabase no navegador", () => {
    const arm = (ks: string[]) => ({ length: ks.length, key: (i: number) => ks[i] ?? null });
    expect(temSessaoGuardada(arm(["hub-gms:filtros:v1", "sb-smcqpshsighimqceumbc-auth-token"]))).toBe(true);
    expect(temSessaoGuardada(arm(["hub-gms:filtros:v1"]))).toBe(false);
    expect(temSessaoGuardada(null)).toBe(false);
  });
});
