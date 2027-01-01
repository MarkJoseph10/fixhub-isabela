import { Link, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Bell, CircleHelp, Gavel, Home, MessageSquare, SearchCheck, UserRound, Wrench } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationContext";
import { useChat } from "../../context/ChatContext";
import useGuestContactUnread from "../../hooks/useGuestContactUnread";

// Phase 2 repair-only bottom nav. Every tab opens a real page.
export default function MobileBottomNav() {
  const { user, isAdmin, isTechnician } = useAuth();
  const { unreadCount } = useNotifications();
  const { unreadChatCount } = useChat();
  const { unread: guestContactUnread, hasThreads: hasGuestContactThreads } = useGuestContactUnread();
  const location = useLocation();

  const tabs = isTechnician
    ? [
        { label: "My jobs", to: "/technician", icon: Wrench },
        { label: "Messages", to: "/technician/messages", icon: MessageSquare, badge: unreadChatCount },
        { label: "Profile", to: "/technician/profile", icon: UserRound }
      ]
    : isAdmin
    ? [
        { label: "Home", to: "/admin", icon: Home },
        { label: "Repairs", to: "/admin/repairs", icon: Wrench },
        { label: "Bidding", to: "/admin/bidding", icon: Gavel },
        { label: "Messages", to: "/admin/messages", icon: CircleHelp, badge: unreadChatCount },
        { label: "Profile", to: "/profile", icon: UserRound }
      ]
    : [
        { label: "Home", to: "/", icon: Home },
        { label: "Bidding", to: "/bidding", icon: Gavel },
        { label: "Track", to: "/track-repair", icon: SearchCheck },
        user
          ? { label: "Alerts", to: "/notifications", icon: Bell, badge: unreadCount }
          : hasGuestContactThreads
            ? { label: "Replies", to: "/contact", icon: MessageSquare, badge: guestContactUnread }
            : { label: "Repair", to: "/?book=1", icon: Wrench },
        { label: "Profile", to: user ? "/profile" : "/auth", icon: UserRound }
      ];

  return (
    <nav aria-label="Mobile" className={`fx-bottomnav${Capacitor.isNativePlatform() ? "" : " md:hidden"}`}>
      <div className="fx-bottom-inner" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(({ label, to, icon: Icon, badge }) => {
          const active =
            to === "/" || to === "/admin"
              ? location.pathname === to
              : location.pathname === to || location.pathname.startsWith(`${to}/`);
          return (
            <Link
              key={label}
              to={to}
              aria-current={active ? "page" : undefined}
              className={`fx-bottom-tab${active ? " is-active" : ""}`}
            >
              <span className="fx-bottom-pill relative">
                <Icon size={20} />
                {badge ? <span className="fx-bottom-badge">{badge > 9 ? "9+" : badge}</span> : null}
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
