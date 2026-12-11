import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate, useLocation, Link } from "react-router-dom";
import ErrorBoundary from "./ErrorBoundary";
import {
  LayoutDashboard, Users, FileText, Newspaper, Briefcase, CalendarDays,
  UserCog, Trash2, Activity, LogOut, Moon, Sun, School, Menu, User, BadgeCheck,
  ClipboardList, FileSpreadsheet, Lightbulb,
} from "lucide-react";
import { getSession, clearSession } from "../services/api";
import { API_BASE_URL } from "../config";
import { pendingCountsApi } from "../services/pendingCountsApi";

const FILE_ROOT = API_BASE_URL.replace("/api", "");

function adminPhotoUrl(path) {
  if (!path) return null;
  const clean = String(path).replace(/\\/g, "/").replace(/^\/+/, "");
  return `${FILE_ROOT}/${clean}`;
}
import { useAdminTheme } from "../theme";
import ToastHost from "./ToastHost";
import DiscardHost from "./DiscardHost";
import ConfirmHost from "./ConfirmHost";
import { askConfirm } from "./confirmBus";

const SEGMENT_TITLES = {
  dashboard: "Dashboard",
  students: "Alumni",
  careers: "Careers",
  "career-report": "Career Report",
  documents: "Documents",
  news: "News",
  jobs: "Jobs",
  events: "Events",
  tracer: "Tracer Study",
  "activity-log": "Activity Log",
  "manage-admins": "Manage Admins",
  trash: "Trash",
  profile: "Profile",
};

function titleFor(pathname) {
  const segment = pathname.split("/")[1];
  return (segment && SEGMENT_TITLES[segment]) || "Dashboard";
}

const GROUPS = [
  {
    label: "Overview",
    items: [
      { path: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
    ],
  },
  {
    label: "Directory",
    // Sensitive alumni data — the registrar (SuperAdmin) only. Staff are
    // outside help and must not browse student records.
    superAdminOnly: true,
    items: [
      { path: "/students", label: "Alumni", Icon: Users },
      { path: "/careers", label: "Careers", Icon: BadgeCheck },
      { path: "/career-report", label: "Career Report", Icon: FileSpreadsheet },
      { path: "/documents", label: "Documents", Icon: FileText },
    ],
  },
  {
    label: "Content",
    items: [
      { path: "/news", label: "News", Icon: Newspaper },
      { path: "/suggestions", label: "Suggestions", Icon: Lightbulb },
      { path: "/jobs", label: "Jobs", Icon: Briefcase },
      { path: "/events", label: "Events", Icon: CalendarDays },
    ],
  },
  {
    // School requirement reporting — both roles are read-only here
    // (mirrors the Moderation group's shared access).
    label: "Reporting",
    items: [{ path: "/tracer", label: "Tracer Study", Icon: ClipboardList }],
  },
];

// Monitoring surfaces — visible to Staff and SuperAdmin alike.
const MODERATION_GROUP = {
  label: "Moderation",
  items: [
    { path: "/activity-log", label: "Activity Log", Icon: Activity },
    { path: "/trash", label: "Trash", Icon: Trash2 },
  ],
};

// Account administration stays SuperAdmin-only.
const SUPER_ADMIN_GROUP = {
  label: "Administration",
  items: [
    { path: "/manage-admins", label: "Manage Admins", Icon: UserCog },
  ],
};

// Self-service profile — every signed-in role gets this.
const ACCOUNT_GROUP = {
  label: "Account",
  items: [
    { path: "/profile", label: "Profile", Icon: User },
  ],
};

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = getSession();
  const { isDark, toggle } = useAdminTheme();
  const [pendingCounts, setPendingCounts] = useState({
    "/suggestions": 0,
    "/careers": 0,
    "/students": 0,
    "/documents": 0,
    "/jobs": 0,
    "/career-report": 0,
  });

  async function handleLogout() {
    if (!(await askConfirm("Are you sure you want to sign out?"))) return;
    clearSession();
    navigate("/login");
  }

  const isSuperAdmin = session?.role === "SuperAdmin";
  const groups = GROUPS
    .filter((group) => !group.superAdminOnly || isSuperAdmin)
    .concat(MODERATION_GROUP, ACCOUNT_GROUP);
  if (isSuperAdmin) groups.push(SUPER_ADMIN_GROUP);

  // Responsive shell: under ~960px the sidebar becomes an overlay drawer
  // so half/quarter windows keep full content width; under ~600px the
  // header compacts (icon-only user block, tighter padding).
  const [vw, setVw] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 1280));
  const [navOpen, setNavOpen] = useState(false);
  // Re-read the session (name/photo) after in-place profile edits.
  const [, setSessionVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setSessionVersion((v) => v + 1);
    window.addEventListener("admin-session-updated", refresh);
    return () => window.removeEventListener("admin-session-updated", refresh);
  }, []);
  const compact = vw < 960;
  const tiny = vw < 600;

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Fetch badge counts on mount, every 60s, and when tab regains focus.
  useEffect(() => {
    let ignore = false;
    async function refresh() {
      try {
        const res = await pendingCountsApi();
        // Map API response keys to nav-path keys.
        // careers   -> /careers        (Pending proofs, latest-per-student)
        // students  -> /students       (Pending year-change requests)
        // jobApplications -> /jobs     (Jobs with >=1 pending application —
        //   counts JOBS, not applicants: one job with 4 pending shows 1; the
        //   per-job total lives as a badge on that job's Applicants link)
        // careerReportMonth -> /career-report (Pending submitted THIS month,
        //   matching the page's own month-scoped stat; the sidebar has no
        //   month picker so it tracks the current month)
        if (!ignore) {
          setPendingCounts({
            "/suggestions": res.suggestions,
            "/careers": res.careers,
            "/students": res.yearChangeRequests,
            "/documents": res.documents,
            "/jobs": res.jobApplications,
            "/career-report": res.careerReportMonth,
          });
        }
      } catch (_) { /* best-effort; badges should never break the UI */ }
    }
    refresh();
    const timer = setInterval(refresh, 60_000);
    const focusListener = () => { ignore = false; refresh(); };
    window.addEventListener("focus", focusListener);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", focusListener);
    };
  }, []);

// Close the drawer on navigation; never leave it stuck open.
  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  // Escape dismisses the open drawer, same as tapping the backdrop.
  useEffect(() => {
    if (!navOpen) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setNavOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [navOpen]);

  // Active nav = gold-soft pill with deep-green text (portal drawer
  // pattern); hover states live in index.css (.admin-nav-link).
  const navItemStyle = (isActive) => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "9px 12px",
    borderRadius: 8,
    textDecoration: "none",
    fontSize: 13.5,
    fontWeight: isActive ? 700 : 500,
    color: isActive ? "var(--brand-deep)" : "var(--sidebar-text)",
    background: isActive ? "var(--gold-soft)" : "transparent",
  });

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--bg)", color: "var(--text)" }}>
      <ToastHost />
      <DiscardHost />
      <ConfirmHost />
      {/* Sidebar — docked on wide screens, overlay drawer when compact */}
      {compact && navOpen && (
        <div
          onClick={() => setNavOpen(false)}
          style={{
            position: "fixed", inset: 0, zIndex: 30,
            background: "var(--overlay)",
          }}
        />
      )}
      <aside
        style={{
          width: 244,
          flexShrink: 0,
          background: "var(--sidebar)",
          color: "var(--sidebar-text)",
          display: "flex",
          flexDirection: "column",
          position: compact ? "fixed" : "sticky",
          top: 0,
          height: "100vh",
          zIndex: compact ? 40 : "auto",
          transform: compact && !navOpen ? "translateX(-105%)" : "none",
          transition: "transform 200ms ease",
          boxShadow: compact && navOpen ? "var(--shadow-md)" : "none",
        }}
      >
        <div style={{ padding: "20px 18px 8px", display: "flex", alignItems: "center", gap: 10 }}>
          <School size={24} color="var(--sidebar-active)" />
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Reunio</div>
            <div style={{ fontSize: 11, color: "var(--sidebar-muted)" }}>Admin Console</div>
          </div>
        </div>

        <nav style={{ flex: 1, overflowY: "auto", padding: "12px 12px" }}>
          {groups.map((group) => (
            <div key={group.label} style={{ marginBottom: 18 }}>
              <div style={{
                fontSize: 10.5, fontWeight: 700, textTransform: "uppercase",
                letterSpacing: 1, color: "var(--sidebar-muted)",
                padding: "0 12px 6px",
              }}>
                {group.label}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {group.items.map(({ path, label, Icon }) => {
                  const badge = pendingCounts[path] ?? 0;
                  const badgeRendered = badge > 0 ? (
                    <span
                      style={{
                        // Circle badge on the right side of the nav link
                        // margin-left: auto pushes it to the right within the flex NavLink
                        marginLeft: "auto",
                        // 1:1 ratio ensures true circle, not oval
                        width: 24,
                        height: 24,
                        // Center the number inside the circle
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        // True circle - 50% makes a perfect circle
                        borderRadius: "50%",
                        fontSize: 13,
                        fontWeight: 700,
                        // Active tab: darker gold (#D6A62F) against pale-yellow active bg.
                        // Inactive tab: bright soft yellow (#F1D66B) against dark-green sidebar.
                        // Text color is always #18251D for readability.
                        ...(location.pathname.startsWith(path)
                          ? { background: "#D6A62F", color: "#18251D" }
                          : { background: "#F1D66B", color: "#18251D" }),
                        // Clip any overflow so the circle stays contained
                        overflow: "hidden",
                        // Subtle shadow for elevation
                        boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                        // Transition for smooth state changes
                        transition: "background 150ms ease, color 150ms ease",
                        // Slight border for definition
                        border: "1px solid rgba(0,0,0,0.1)",
                      }}
                    >
                      {badge}
                    </span>
                  ) : null;

                  return (
                    <NavLink
                      key={path}
                      to={path}
                      end={path === "/dashboard"}
                      className="admin-nav-link"
                      style={({ isActive }) => navItemStyle(isActive || location.pathname.startsWith(path))}
                    >
                      <Icon size={17} />
                      {label}
                      {badgeRendered}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div style={{ padding: 12, borderTop: "1px solid var(--sidebar-border)" }}>
          <button
            onClick={handleLogout}
            style={{
              display: "flex", alignItems: "center", gap: 10, width: "100%",
              padding: "9px 12px", borderRadius: 8, cursor: "pointer",
              border: "none", background: "transparent",
              color: "var(--sidebar-muted)", fontSize: 13.5,
            }}
          >
            <LogOut size={17} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        {/* CDM portal chrome: deep-green bar + signature gold strip.
            Brand surface — fixed colors, correct in light AND dark. */}
        <header
          style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            gap: 12,
            padding: tiny ? "10px 12px" : compact ? "12px 16px" : "14px 28px",
            background: "var(--brand-deep)",
            borderBottom: "3px solid var(--gold)",
            position: "sticky", top: 0, zIndex: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            {compact && (
              <button
                onClick={() => setNavOpen((v) => !v)}
                title="Open navigation"
                aria-label="Open navigation"
                aria-expanded={navOpen}
                style={{
                  width: 36, height: 36, borderRadius: 8, cursor: "pointer", flexShrink: 0,
                  border: "1px solid rgba(255,255,255,0.24)",
                  background: "rgba(255,255,255,0.14)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#FFFFFF",
                }}
              >
                <Menu size={18} />
              </button>
            )}
            <h1 style={{
              margin: 0, fontWeight: 800, letterSpacing: -0.3,
              fontSize: tiny ? 19 : 24, color: "#FFFFFF",
              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
            }}>
              {titleFor(location.pathname)}
            </h1>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: tiny ? 8 : 14, flexShrink: 0 }}>
            <Link
              to="/profile"
              title="View your profile"
              style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "inherit" }}
            >
              {adminPhotoUrl(session?.profilePicturePath) ? (
                <img
                  src={adminPhotoUrl(session?.profilePicturePath)}
                  alt=""
                  style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover" }}
                />
              ) : (
                <div style={{
                  width: 32, height: 32, borderRadius: "50%",
                  background: "var(--gold-soft)", color: "var(--brand-deep)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontWeight: 700, fontSize: 14,
                }}>
                  {(session?.fullName || "A").charAt(0).toUpperCase()}
                </div>
              )}
              {!tiny && (
                <div style={{ lineHeight: 1.2 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#FFFFFF" }}>
                    {session?.fullName}
                  </div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.72)" }}>
                    {session?.role}
                  </div>
                </div>
              )}
            </Link>

            <button
              onClick={toggle}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              style={{
                width: 36, height: 36, borderRadius: 8, cursor: "pointer",
                border: "1px solid rgba(255,255,255,0.24)",
                background: "rgba(255,255,255,0.14)",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "#FFFFFF",
              }}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>

        <main style={{ flex: 1, padding: tiny ? 12 : compact ? 16 : 28, overflow: "auto", minWidth: 0 }}>
          {/* Page-level crash guard: a broken page shows the fallback while
              the sidebar/header stay usable. Keying on pathname clears the
              error as soon as the user navigates elsewhere. */}
          <ErrorBoundary key={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
