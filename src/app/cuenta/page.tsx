import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { LogoutButton } from "./logout-button";
import { assignRole } from "./roles";
import { SubmitButton } from "@/app/submit-button";
import { CopyUuidButton } from "./copy-uuid-button";
import { AdminPermitsPanel } from "./admin-permits";

export const dynamic = "force-dynamic";

export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; lang?: string }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "es";
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const nextLang = lang === "es" ? "en" : "es";

  const supabase = await supabaseServer();
  if (!supabase) redirect("/acceso?status=unavailable");
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect("/acceso");
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  const { status } = sp;
  const roleNames: Record<string, string> = {
    tourist: t("Turista", "Tourist"),
    operator: t("Operador", "Operator"),
    administrator: t("Administrador", "Administrator"),
  };

  return (
    <main id="contenido" className="page-wrap" lang={lang}>
      <div className="top-utility-row">
        <Link className="back-link" href={lang === "en" ? "/?lang=en" : "/"}>
          ← {t("Volver al inicio", "Back to home")}
        </Link>
        <Link className="lang-switch" href={`/cuenta?lang=${nextLang}`} hrefLang={nextLang}>
          {lang === "es" ? "English" : "Español"}
        </Link>
      </div>

      <div className="travel-sheet account-sheet">
        <section className="sheet-body" aria-labelledby="account-title">
          <div className="section-heading">
            <h1 id="account-title">{t("Mi cuenta", "My account")}</h1>
            <span className="status-mark">{t("Sesión iniciada", "Signed in")}</span>
          </div>
          <p className="intro">
            {t("Tu perfil, rol verificado y accesos rápidos en un mismo cuaderno.", "Your profile, verified role and quick shortcuts in one notebook.")}
          </p>
          <dl className="profile-fields">
            <div>
              <dt>{t("Correo electrónico", "Email address")}</dt>
              <dd>{user.email}</dd>
            </div>
            {!profileError && profile && (
              <div>
                <dt>{t("Tipo de cuenta", "Account role")}</dt>
                <dd>{roleNames[profile.role] ?? profile.role}</dd>
              </div>
            )}
          </dl>
          <details className="support-id" open>
            <summary>{t("Identificador para soporte (UUID)", "Support identifier (UUID)")}</summary>
            <div className="uuid-row">
              <code>{user.id}</code>
              <CopyUuidButton value={user.id} lang={lang} />
            </div>
          </details>
          {profileError || !profile ? (
            <p className="notice" role="alert">
              {t("No se pudo consultar tu perfil. Inténtalo más tarde.", "Could not load your profile. Try again later.")}
            </p>
          ) : null}
          {status === "failed" && (
            <p role="alert">{t("No se pudo cerrar la sesión. Inténtalo de nuevo.", "Could not sign out. Try again.")}</p>
          )}
          {status === "role-invalid" && (
            <p role="alert">{t("Introduce un identificador UUID y un rol válido.", "Enter a valid UUID and role.")}</p>
          )}
          {status === "role-denied" && (
            <p role="alert">
              {t(
                "No se pudo asignar el rol. Revisa tus permisos, la cuenta de destino y que quede al menos un administrador.",
                "Could not assign role. Check permissions, target account and ensure at least one administrator remains."
              )}
            </p>
          )}
          {status === "role-updated" && (
            <p role="status">{t("Rol actualizado.", "Role updated.")}</p>
          )}

          <div className="today-routes">
            <h3>{t("Tus rutas de hoy", "Your shortcuts today")}</h3>
            {profile?.role === "operator" && (
              <div className="action-row operator-actions">
                <Link className="button" href={`/operador?lang=${lang}`}>
                  {t("Gestionar salidas y flota", "Manage departures & fleet")}
                </Link>
                <a className="button button-secondary" href={`/embarque.html?lang=${lang}`}>
                  {t("Preparar embarque offline", "Prepare offline boarding")}
                </a>
                <Link className="button button-secondary" href={`/viajes?lang=${lang}`}>
                  {t("Ver catálogo público", "View public catalog")}
                </Link>
              </div>
            )}
            {profile?.role === "tourist" && (
              <div className="action-row operator-actions">
                <Link className="button" href={`/viajes?lang=${lang}`}>
                  {t("Explorar salidas", "Explore departures")}
                </Link>
                <Link className="button button-secondary" href={`/mis-viajes?lang=${lang}`}>
                  {t("Mis reservas y tickets", "My bookings & tickets")}
                </Link>
              </div>
            )}
            {profile?.role === "administrator" && (
              <div className="action-row operator-actions">
                <Link className="button" href={`/viajes?lang=${lang}`}>
                  {t("Ver catálogo publicado", "View published catalog")}
                </Link>
                <a className="button button-secondary" href="#admin-permits-title">
                  {t("Revisar permisos DICAPI", "Review DICAPI permits")}
                </a>
              </div>
            )}
          </div>

          <LogoutButton />
        </section>

        <aside className="sheet-aside">
          <h2>
            {t("Tu próxima página:", "Your next page:")}
            <br />
            {t("el Titicaca.", "Lake Titicaca.")}
          </h2>
          <p>
            {t(
              "Consulta las salidas, verifica los permisos DICAPI y revisa los cargos antes de reservar desde una cuenta de turista.",
              "Browse departures, verify DICAPI permits and inspect fare breakdowns before booking with a tourist account."
            )}
          </p>
          <p className="small-print">
            {t(
              "Todas las salidas publicadas cuentan con permiso DICAPI aprobado vigente y desglose completo de cargos antes de reservar.",
              "All published departures hold an active approved DICAPI permit and full fare breakdown before booking."
            )}
          </p>
          <Link href={`/viajes?lang=${lang}`}>{t("Explorar salidas", "Explore departures")}</Link>
        </aside>
      </div>

      {!profileError && profile?.role === "administrator" && (
        <>
          <AdminPermitsPanel lang={lang} />
          <section className="admin-section" aria-label={t("Administración de cuentas", "Account administration")}>
            <form action={assignRole}>
              <fieldset>
                <legend>{t("Asignar rol", "Assign role")}</legend>
                <p>
                  {t(
                    "Gestiona el acceso de una cuenta usando su identificador UUID. Solo los administradores pueden realizar esta acción.",
                    "Manage account access using its UUID. Only administrators can perform this action."
                  )}
                </p>
                <label htmlFor="target">{t("Identificador de la cuenta de destino", "Target account UUID")}</label>
                <input id="target" name="target" required maxLength={36} />
                <label htmlFor="role">{t("Rol", "Role")}</label>
                <select id="role" name="role" defaultValue="tourist">
                  <option value="tourist">{t("Turista", "Tourist")}</option>
                  <option value="operator">{t("Operador", "Operator")}</option>
                  <option value="administrator">{t("Administrador", "Administrator")}</option>
                </select>
                <SubmitButton>{t("Guardar rol", "Save role")}</SubmitButton>
              </fieldset>
            </form>
          </section>
        </>
      )}
    </main>
  );
}
