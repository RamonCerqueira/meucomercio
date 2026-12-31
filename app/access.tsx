import { useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  IdCard,
  Download,
  UserPlus,
  Users,
  KeyRound,
} from "lucide-react";
import { brand, Shop, money } from "./visual";
type Member = {
  id: number;
  name: string;
  admin: boolean;
  active: boolean;
  posOnly: boolean;
};
export type Gate = {
  name: string;
  users: Member[];
  seats: number;
  temporary?: boolean;
};
export type Account = {
  shop: {
    fiscalCompany?: boolean;
    document?: string | null;
    name: string;
    code: string;
    seats: number;
    monthly: number;
    plan: string;
    due: string | null;
    grace: number;
    id: number;
  };
  me: Member;
  users: Member[];
};
type Props = {
  busy: boolean;
  error: string;
  run: (body: unknown, path: string) => Promise<void>;
};
function AndroidDownload() {
  const [local, setLocal] = useState<number | null>(null);
  const [release, update] = useState<{
    code: number;
    version: string;
    bytes: number;
  }>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    setLocal(Number(document.documentElement.dataset.androidCode) || 0);
    const controller = new AbortController();
    function refresh() {
      fetch("/android/version.json", {
        cache: "no-store",
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => {
          if (
            v &&
            Number.isSafeInteger(v.code) &&
            typeof v.version === "string" &&
            v.bytes > 0
          )
            update(v);
        })
        .catch(() => {});
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (local === null || (local && (!release || release.code <= local)))
    return null;
  return (
    <div className="android-download">
      {!local && (
        <img
          src="/android.svg"
          width="112"
          height="112"
          alt="QR Code para baixar o Meu Comércio no Android"
        />
      )}
      <div>
        <strong>
          {local ? "Atualização disponível" : "Meu Comércio no Android"}
        </strong>
        {!local && (
          <p>Aponte a câmera do celular para o QR Code ou use o link abaixo.</p>
        )}
        <a
          href="/android/MeuComercio.apk"
          download="MeuComercio.apk"
          onClick={async (e) => {
            if (!local) return;
            e.preventDefault();
            try {
              await (
                window as any
              ).Capacitor.Plugins.StorePrint.downloadUpdate();
            } catch {
              fail(true);
            }
          }}
        >
          <Download aria-hidden="true" />
          {local ? "Atualizar aplicativo" : "Baixar APK"}
          {release && (
            <small>
              v{release.version} ·{" "}
              {(release.bytes / 1000000).toFixed(2).replace(".", ",")} MB
            </small>
          )}
        </a>
        {failed && (
          <span role="alert">
            Abra meucomercio.genioplay.com.br no navegador para baixar.
          </span>
        )}
      </div>
    </div>
  );
}
export function Access({
  gate,
  busy,
  error,
  run,
  loading,
}: { gate?: Gate; loading: boolean } & Props) {
  const [visible, reveal] = useState(false);
  const temporary = gate?.temporary;
  const setup = gate && !temporary && !gate.users.length;
  return (
    <main className="login">
      <div className="hero">
        {brand}
        <div>
          <h1>
            Sua loja,
            <br />
            suas conquistas.
          </h1>
          <p>Tudo o que você precisa para vender, organizar e crescer.</p>
        </div>
        <Shop />
      </div>
      <div className="access">
        <form
          key={temporary ? "temporary" : gate ? "personal" : "store"}
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            localStorage.removeItem("storeCode");
            reveal(false);
            void run(
              !gate || temporary
                ? f
                : setup
                  ? { ...f, setup: true }
                  : { ...f, id: Number(f.id) },
              temporary ? "activate" : gate ? "enter" : "login",
            );
          }}
        >
          {brand}
          <h2>
            {!gate
              ? "Boas-vindas!"
              : temporary
                ? "Defina a senha da loja"
                : setup
                  ? "Crie seu administrador"
                  : gate.name}
          </h2>
          <p>
            {!gate
              ? "Abra sua loja para acessar a equipe."
              : temporary
                ? "A senha do Super Admin é provisória. Escolha uma nova senha para abrir " +
                  gate.name +
                  ". Depois, use uma senha pessoal para cada usuário."
                : setup
                  ? "Este será o primeiro de " +
                    gate.seats +
                    " usuários da loja. Use uma senha pessoal diferente da senha da loja."
                  : "Escolha seu usuário e entre com a senha pessoal."}
          </p>
          {!gate ? (
            <label>
              CPF ou CNPJ do contratante
              <span className="search">
                <IdCard aria-hidden="true" />
                <input
                  name="code"
                  placeholder="Digite o CPF ou CNPJ"
                  autoCapitalize="characters"
                  spellCheck={false}
                  required
                  autoComplete="username"
                />
              </span>
            </label>
          ) : temporary ? null : setup ? (
            <label>
              Nome do administrador
              <input name="name" minLength={2} maxLength={60} required />
            </label>
          ) : (
            <label>
              Usuário
              <select name="id">
                {gate.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.admin ? " · Administrador" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="password-field">
            <label htmlFor="login-password">
              {temporary
                ? "Nova senha da loja"
                : gate
                  ? "Senha pessoal"
                  : "Senha da loja"}
            </label>
            <div className="search">
              <LockKeyhole />
              <input
                name="password"
                id="login-password"
                onInput={(e) => {
                  const confirm = e.currentTarget.form?.elements.namedItem(
                    "confirmation",
                  ) as HTMLInputElement | null;
                  if (confirm)
                    confirm.setCustomValidity(
                      confirm.value && confirm.value !== e.currentTarget.value
                        ? "As senhas precisam coincidir."
                        : "",
                    );
                }}
                type={visible ? "text" : "password"}
                minLength={8}
                maxLength={128}
                required
                autoComplete={
                  setup || temporary ? "new-password" : "current-password"
                }
                placeholder={
                  setup || temporary
                    ? "Pelo menos 8 caracteres"
                    : "Digite sua senha"
                }
              />
              <button
                type="button"
                className="plain"
                aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                aria-controls="login-password"
                onClick={() => reveal(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>
          {(setup || temporary) && (
            <label>
              {temporary
                ? "Confirmar nova senha da loja"
                : "Confirmar senha pessoal"}
              <input
                type="password"
                name="confirmation"
                autoComplete="new-password"
                required
                onInput={(e) => {
                  const input = e.currentTarget;
                  input.setCustomValidity(
                    input.value ===
                      (
                        input.form!.elements.namedItem(
                          "password",
                        ) as HTMLInputElement
                      ).value
                      ? ""
                      : "As senhas precisam coincidir.",
                  );
                }}
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy || loading} className="wide">
            {loading
              ? "Conectando…"
              : !gate
                ? "Abrir loja"
                : temporary
                  ? "Salvar nova senha e continuar"
                  : setup
                    ? "Criar administrador"
                    : "Entrar na loja"}
            <ArrowRight />
          </button>
          {gate && (
            <button
              type="button"
              className="plain wide"
              onClick={() => {
                reveal(false);
                void run({}, "logout");
              }}
            >
              Voltar para lojas
            </button>
          )}
          {!gate && (
            <details className="store-help">
              <summary>Esqueci a senha da loja</summary>
              <p>
                Solicite uma senha provisória ao Super Admin da GenioPlay.
                Informe o código da loja. Não envie sua senha atual.
              </p>
            </details>
          )}
          {!gate && <AndroidDownload />}
        </form>
      </div>
    </main>
  );
}
export function Team({
  data,
  busy,
  run,
}: { data: Account } & Omit<Props, "error">) {
  const { shop, users, me } = data;
  const active = users.filter((u) => u.active).length;
  const [target, edit] = useState<Member>();
  const [adding, add] = useState(false);
  return (
    <>
      <section>
        <div className="row">
          <div>
            <h3>{shop.name}</h3>
            <small>Contrato Meu Comércio</small>
          </div>
          <div>
            <b>Plano {shop.plan}</b>
            <small>
              {shop.due
                ? "Vencimento " +
                  shop.due.split("-").reverse().join("/") +
                  " · " +
                  shop.grace +
                  " dias de tolerância"
                : "Sem vencimento definido"}
            </small>
            <small>{money(shop.monthly)} / mês por loja</small>
          </div>
        </div>
        {me.admin && (
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                {
                  action: "rename",
                  name: new FormData(e.currentTarget).get("name"),
                },
                "team",
              );
            }}
          >
            <label>
              Nome da loja
              <input
                defaultValue={shop.name}
                name="name"
                minLength={2}
                maxLength={60}
                required
              />
            </label>
            <button disabled={busy} className="ghost">
              Salvar nome
            </button>
          </form>
        )}
      </section>
      <section>
        <div className="row">
          <div>
            <h3>Equipe da loja</h3>
            <small>
              {active} de {shop.seats} usuários ativos · Administrador incluído
            </small>
          </div>
          {me.admin && (
            <button
              disabled={busy || active >= shop.seats}
              onClick={() => {
                edit(undefined);
                add(true);
              }}
            >
              <UserPlus />
              Novo usuário
            </button>
          )}
        </div>
        {users.map((u) => (
          <article key={u.id}>
            <i>
              <Users />
            </i>
            <div className="grow">
              <b>
                {u.name}
                {u.id === me.id ? " (você)" : ""}
              </b>
              <small>
                {u.admin
                  ? "Administrador"
                  : u.posOnly
                    ? "Somente PDV"
                    : "Operador completo"}{" "}
                · {u.active ? "Ativo" : "Inativo"}
              </small>
            </div>
            {me.admin && (
              <div className="actions">
                {!u.admin && (
                  <button
                    className="ghost"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          u.posOnly
                            ? "Liberar estoque, financeiro, fiado, descontos e estornos para " +
                                u.name +
                                "?"
                            : "Restringir " +
                                u.name +
                                " a vendas sem fiado nem desconto?",
                        )
                      )
                        void run(
                          { action: "access", id: u.id, posOnly: !u.posOnly },
                          "team",
                        );
                    }}
                  >
                    {u.posOnly
                      ? "Liberar operação completa"
                      : "Restringir ao PDV"}
                  </button>
                )}
                <button
                  className="ghost"
                  onClick={() => {
                    edit(u);
                    add(false);
                  }}
                >
                  <KeyRound />
                  Redefinir senha
                </button>
                {!u.admin && (
                  <button
                    className="ghost"
                    disabled={busy || (!u.active && active >= shop.seats)}
                    onClick={() => run({ action: "toggle", id: u.id }, "team")}
                  >
                    {u.active ? "Desativar" : "Ativar"}
                  </button>
                )}
              </div>
            )}
          </article>
        ))}
        {me.admin && (adding || target) && (
          <form
            key={target?.id || "new"}
            onSubmit={async (e) => {
              e.preventDefault();
              const fields = Object.fromEntries(new FormData(e.currentTarget));
              await run(
                {
                  ...fields,
                  posOnly: fields.posOnly === "yes",
                  action: adding ? "add" : "reset",
                  id: target?.id,
                },
                "team",
              );
              edit(undefined);
              add(false);
            }}
          >
            <h3>
              {adding ? "Cadastrar operador" : "Nova senha de " + target?.name}
            </h3>
            {adding && (
              <>
                <label>
                  Perfil de acesso
                  <select name="posOnly">
                    <option value="yes">Somente PDV</option>
                    <option value="no">Operador completo</option>
                  </select>
                </label>
                <p>
                  Somente PDV permite vender sem fiado nem desconto e imprimir o
                  cupom. O operador completo também acessa custos, estoque,
                  financeiro e estornos.
                </p>
                <label>
                  Nome do usuário
                  <input required name="name" minLength={2} maxLength={60} />
                </label>
              </>
            )}
            <label>
              Senha pessoal
              <input
                name="password"
                type="password"
                minLength={8}
                maxLength={128}
                required
                autoComplete="new-password"
              />
            </label>
            <div className="actions">
              <button disabled={busy}>
                {adding ? "Cadastrar" : "Salvar senha"}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  edit(undefined);
                  add(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
