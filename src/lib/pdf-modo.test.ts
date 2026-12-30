import { afterEach, describe, expect, it, vi } from "vitest";
import { capturarModoPdf, modoDesenho } from "./pdf-modo";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const CHROME_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
const com = (ua: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);

describe("como o aparelho desenha os PDFs", () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); window.history.replaceState(null, "", "/"); });

  it("iPhone e Safari ficam no desenho antigo; Android, Windows e Firefox no rápido", () => {
    for (const ua of [IPHONE, CHROME_IOS]) { com(ua); expect(modoDesenho()).toBe("reserva"); }
    for (const ua of [ANDROID, WINDOWS, FIREFOX]) { com(ua); expect(modoDesenho()).toBe("rapido"); }
  });

  it("?pdf=rapido liga o teste no aparelho, ?pdf=reserva volta e ?pdf=auto esquece a escolha", () => {
    com(IPHONE);
    window.history.replaceState(null, "", "/?pdf=rapido"); capturarModoPdf();
    window.history.replaceState(null, "", "/analisar-trabalho");
    expect(modoDesenho()).toBe("rapido");
    com(ANDROID);
    window.history.replaceState(null, "", "/?pdf=reserva"); capturarModoPdf();
    expect(modoDesenho()).toBe("reserva");
    window.history.replaceState(null, "", "/?pdf=auto"); capturarModoPdf();
    expect(modoDesenho()).toBe("rapido");
  });
});
