"use client";

import Image from "next/image";
import Link from 'next/link';
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BriefcaseTabIcon, HomeTabIcon, MailTabIcon } from "../components/icons";
import { headshotUrl } from "../utility/utilities";

// Pixels of continuous scrolling in one direction before the nav toggles,
// so small jitters (or a resting thumb) don't make it flicker.
const SCROLL_DELTA_THRESHOLD = 10;
// Always keep the nav visible near the top of the page.
const TOP_OFFSET = 64;
// How long the desktop nav background and buttons stay revealed on initial load before fading out.
const DESKTOP_NAV_INTRO_MS = 2200;
// How long after navigating to a new page before the desktop nav auto-recedes/unhovers.
const DESKTOP_NAV_POST_NAV_MS = 3500;
// Minimum pointer movement (px) inside the bar after an auto-recede before hover re-engages.
const DESKTOP_NAV_REHOVER_DISTANCE = 6;
// Scroll distance before the fixed desktop nav tucks to half height.
const DESKTOP_SCROLL_THRESHOLD = 24;

/**
 * Mobile app style "hide on scroll down, reveal on scroll up".
 * Returns true while the user is scrolling down past the top of the page.
 */
const useHideOnScrollDown = () => {
    const [hidden, setHidden] = useState(false);
    const lastY = useRef(0);
    const ticking = useRef(false);

    useEffect(() => {
        const readY = () => {
            // Clamp so iOS rubber-band overscroll at the top/bottom
            // doesn't register as a direction change.
            const maxY = document.documentElement.scrollHeight - window.innerHeight;
            return Math.min(Math.max(window.scrollY, 0), Math.max(maxY, 0));
        };

        lastY.current = readY();

        const update = () => {
            ticking.current = false;
            const y = readY();
            const delta = y - lastY.current;

            if (y <= TOP_OFFSET) {
                setHidden(false);
                lastY.current = y;
                return;
            }
            if (Math.abs(delta) < SCROLL_DELTA_THRESHOLD) return;

            setHidden(delta > 0);
            lastY.current = y;
        };

        const onScroll = () => {
            if (ticking.current) return;
            ticking.current = true;
            window.requestAnimationFrame(update);
        };

        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    return [hidden, setHidden] as const;
};

const isActivePath = (pathname: string | null, href: string) => {
    if (!pathname) return false;
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
};

type MobileTabProps = {
    href: string;
    label: string;
    active: boolean;
    icon: ReactNode;
    className?: string;
};

const MobileTab = ({ href, label, active, icon, className = "" }: MobileTabProps) => (
    <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 min-h-[50px] px-2 py-1.5 rounded-full
            text-[11px] leading-none tracking-tight select-none
            transition-[background-color,color,transform] duration-200
            active:scale-95 active:bg-neutral-900/[0.06] dark:active:bg-white/10
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-600/80 dark:focus-visible:ring-purple-300/80
            ${active
                ? "mobile-nav-tab-active font-semibold text-purple-800 dark:text-purple-300"
                : "text-neutral-800 hover:bg-neutral-900/[0.04] dark:text-neutral-200 dark:hover:bg-white/[0.06]"}
            ${className}`}
    >
        <span className="flex h-6 w-6 items-center justify-center">{icon}</span>
        <span className="truncate">{label}</span>
    </Link>
);

/** Mobile app style floating island bottom tab bar (below lg only). */
const MobileTabBar = () => {
    const pathname = usePathname();
    const [hidden, setHidden] = useHideOnScrollDown();
    const active = (href: string) => isActivePath(pathname, href);
    const ring = (on: boolean) =>
        on ? "ring-2 ring-purple-800 dark:ring-purple-300" : "ring-1 ring-neutral-900/15 dark:ring-white/20";

    return (
        <section
            data-testid="mobile-primary-nav"
            data-hidden={hidden}
            // Bring the bar back if a keyboard user tabs into it while it's hidden
            onFocus={() => setHidden(false)}
            className={`lg:hidden fixed inset-x-0 bottom-0 z-40 font-sans pointer-events-none
                px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom))]
                transition-[transform,opacity] duration-300 ease-in-out motion-reduce:transition-none
                ${hidden ? "translate-y-full opacity-0" : "translate-y-0 opacity-100"}`}
        >
            <div
                data-testid="mobile-nav-island"
                className="mobile-nav-island pointer-events-auto mx-auto flex w-full max-w-md md:max-w-lg items-center gap-1 rounded-full p-1.5"
            >
                <MobileTab
                    href="/"
                    label="Home"
                    active={active("/")}
                    icon={<HomeTabIcon filled={active("/")} />}
                />
                <MobileTab
                    href="/experiences"
                    label="Career"
                    active={active("/experiences")}
                    icon={<BriefcaseTabIcon filled={active("/experiences")} />}
                />
                <MobileTab
                    href="/nyu"
                    label="NYU"
                    active={active("/nyu")}
                    icon={
                        <span className={`relative block h-6 w-6 overflow-hidden rounded-md bg-white ${ring(active("/nyu"))}`}>
                            <Image src="/nyu-torch.png" alt="" fill sizes="24px" className="object-contain" unoptimized />
                        </span>
                    }
                />
                <MobileTab
                    href="/contact"
                    label="Contact"
                    active={active("/contact")}
                    icon={<MailTabIcon filled={active("/contact")} />}
                />
                {/* Profile tab sits rightmost, like a mobile app's "You" tab */}
                <MobileTab
                    href="/about"
                    label="About"
                    active={active("/about")}
                    icon={
                        <span className={`relative block h-6 w-6 overflow-hidden rounded-full ${ring(active("/about"))}`}>
                            <Image src={headshotUrl} alt="" fill sizes="24px" className="object-cover" />
                        </span>
                    }
                />
            </div>
        </section>
    );
};

const DESKTOP_NAV_LINKS = [
    { href: "/", label: "Home" },
    { href: "/about", label: "About" },
    { href: "/experiences", label: "Experiences" },
    { href: "/nyu", label: "NYU Stern" },
    { href: "/contact", label: "Contact" },
] as const;

/**
 * Desktop top navigation bar (lg and up).
 * - Reveals its purple gradient background and buttons on initial load, then fades them out
 *   so visitors discover the hover-revealed bar.
 * - Stays fixed at the top while scrolling, tucked to half height (-translate-y-1/2),
 *   and smoothly slides out to full height with background and buttons on hover or focus.
 * - After navigating to a different page, automatically recedes and unhovers after ~3.5s
 *   (or immediately on mouse leave) without waiting for a click elsewhere on the page.
 */
const DesktopNav = () => {
    const pathname = usePathname();
    const navRef = useRef<HTMLElement>(null);
    const prevPathnameRef = useRef(pathname);
    const postNavTimerRef = useRef<number | null>(null);
    const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
    const dismissPointerRef = useRef<{ x: number; y: number } | null>(null);

    const [introVisible, setIntroVisible] = useState(true);
    const [scrolled, setScrolled] = useState(false);
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);

    const clearPostNavTimer = () => {
        if (postNavTimerRef.current !== null) {
            window.clearTimeout(postNavTimerRef.current);
            postNavTimerRef.current = null;
        }
    };

    const blurNavFocus = () => {
        if (
            navRef.current &&
            document.activeElement instanceof HTMLElement &&
            navRef.current.contains(document.activeElement)
        ) {
            document.activeElement.blur();
        }
    };

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setIntroVisible(false);
        }, DESKTOP_NAV_INTRO_MS);
        return () => window.clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (prevPathnameRef.current === pathname) return;
        prevPathnameRef.current = pathname;

        clearPostNavTimer();
        postNavTimerRef.current = window.setTimeout(() => {
            postNavTimerRef.current = null;
            dismissPointerRef.current = lastPointerRef.current;
            setIntroVisible(false);
            setHovered(false);
            setFocused(false);
            blurNavFocus();
        }, DESKTOP_NAV_POST_NAV_MS);

        return clearPostNavTimer;
    }, [pathname]);

    useEffect(() => {
        let ticking = false;
        const syncScroll = () => {
            ticking = false;
            setScrolled(window.scrollY > DESKTOP_SCROLL_THRESHOLD);
        };
        const onScroll = () => {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(syncScroll);
        };

        syncScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    const revealed = introVisible || hovered || focused;
    const collapsed = scrolled && !revealed;

    return (
        <>
            {/* Preserves top spacing in document flow while the fixed desktop header sits above it */}
            <div className="hidden lg:block lg:h-24 w-full shrink-0" aria-hidden="true" />
            <section
                ref={navRef}
                data-testid="desktop-primary-nav"
                data-revealed={revealed}
                data-scrolled={scrolled}
                data-collapsed={collapsed}
                onMouseEnter={(event) => {
                    lastPointerRef.current = { x: event.clientX, y: event.clientY };
                    dismissPointerRef.current = null;
                    setHovered(true);
                }}
                onMouseMove={(event) => {
                    lastPointerRef.current = { x: event.clientX, y: event.clientY };
                    if (!hovered && dismissPointerRef.current) {
                        const dx = event.clientX - dismissPointerRef.current.x;
                        const dy = event.clientY - dismissPointerRef.current.y;
                        if (Math.hypot(dx, dy) >= DESKTOP_NAV_REHOVER_DISTANCE) {
                            dismissPointerRef.current = null;
                            setHovered(true);
                        }
                    }
                }}
                onMouseLeave={() => {
                    clearPostNavTimer();
                    dismissPointerRef.current = null;
                    setHovered(false);
                    setFocused(false);
                    blurNavFocus();
                }}
                onFocus={() => setFocused(true)}
                onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        clearPostNavTimer();
                        setFocused(false);
                    }
                }}
                className={`max-lg:hidden fixed inset-x-0 top-0 z-40 flex h-24 w-full items-center justify-center overflow-hidden
                    rounded-b-xl border-b border-gray-300/90 bg-gray-200/85 px-4 backdrop-blur-md
                    dark:border-neutral-800 dark:bg-zinc-800/45
                    transition-[transform,box-shadow] duration-300 ease-in-out motion-reduce:transition-none
                    ${revealed ? "shadow-none" : "shadow-2xl shadow-purple-800/40"}
                    ${collapsed ? "-translate-y-1/2" : "translate-y-0"}`}
            >
                <div
                    data-testid="desktop-nav-bg"
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 rounded-b-xl bg-gradient-to-t from-purple-800 to-zinc-800/30
                        dark:bg-purple-800 dark:bg-none
                        transition-opacity ease-in-out motion-reduce:transition-none
                        ${revealed ? "opacity-100 duration-300" : "opacity-0 duration-700"}`}
                />
                <div
                    data-testid="desktop-nav-links"
                    className={`relative z-10 grid grid-cols-5 gap-2
                        transition-opacity ease-in-out motion-reduce:transition-none
                        ${revealed ? "opacity-100 pointer-events-auto duration-300" : "opacity-0 pointer-events-none duration-700"}`}
                >
                    {DESKTOP_NAV_LINKS.map(({ href, label }) => {
                        const isActive = isActivePath(pathname, href);
                        return (
                            <Link
                                key={href}
                                href={href}
                                tabIndex={0}
                                aria-current={isActive ? "page" : undefined}
                                className={`inline-flex items-center justify-center m-2 px-3 py-1 rounded-md border border-white text-white
                                    transition duration-300 ease-in-out hover:-translate-y-1 hover:scale-110
                                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/90
                                    ${isActive ? "bg-white/15 font-semibold" : "bg-transparent hover:bg-transparent"}`}
                            >
                                <span className="p-2 whitespace-nowrap">{label}</span>
                            </Link>
                        );
                    })}
                </div>
            </section>
        </>
    );
};

export const Navigation = () => {
    return (<nav className="flex flex-col items-center justify-between font-nyu" id="navigation">
        <div className="w-full font-mono text-sm">
            {/* Header on desktop (lg and up) */}
            <DesktopNav />

            {/* Bottom tab bar on mobile */}
            <MobileTabBar />

            {/* Contact us Footer on Desktop, On top on Mobile (hidden — slated for removal) */}
            <section
                data-testid="contact-footer"
                hidden
                aria-hidden="true"
                className={`hidden group fixed left-0 top-0 lg:top-auto lg:bottom-0 w-full items-end justify-center lg:h-12
                bg-gradient-to-t from-zinc-200 via-white dark:from-purple-800 dark:via-purple-900 
                hover:bg-purple-800 hover:h-fit rounded-[36px]
                transition ease-in-out delay-150 group-hover:duration-300
                `
            }>
                <span className="animate-pulse mt-2 group-hover:hidden text-purple-800 dark:invert">contact information</span>
                <div className="hidden group-hover:block mx-4 mt-0 lg:mt-2">
                    <div className="group-hover:flex justify-content-center mt-2">
                        <Link
                            href="https://bsky.app/profile/thisisarnab.bsky.social"
                            title="bluesky profile of arnab"
                            target="_blank"
                        >
                            <Image
                                className="hover:scale-110 mr-2"
                                src="/bluesky.svg"
                                alt="bluesky logo"
                                width={30}
                                height={30}
                                unoptimized
                            />
                        </Link>
                        <Link
                            href="https://www.linkedin.com/in/arnab156/"
                            title="linked in profile of arnab"
                            target="_blank"
                        >
                            <Image
                                className="hover:scale-110 mr-2"
                                src="/linkedin.svg"
                                alt="linkedin image"
                                width={30}
                                height={30}
                                unoptimized
                            />
                        </Link>
                        <Link
                            href="https://www.instagram.com/arnab_by_the_ocean"
                            title="instagram profile of arnab"
                            target="_blank"
                        >
                            <Image
                                className="hover:scale-110 mr-2"
                                src="/instagram.svg"
                                alt="instagram logo"
                                width={30}
                                height={30}
                                unoptimized
                            />
                        </Link>
                        <Link
                            href="https://www.youtube.com/arnab156"
                            title="youtube channel of arnab"
                            target="_blank"
                        >
                            <Image
                                className="hover:scale-110 mr-2"
                                src="/youtube.svg"
                                alt="youtube logo"
                                width={30}
                                height={30}
                                unoptimized
                            />
                        </Link>
                        <Link
                            href="/contact#book-now" aria-label="go to calendar to schedule a google meet"
                        >
                            <Image
                                className="hover:scale-110"
                                src="/calendar.svg"
                                alt="google calendar"
                                width={30}
                                height={30}
                                unoptimized
                            />
                        </Link>
                    </div>
                    <p className="mb-2 mt-2">Copyrights and all Rights Reserved.</p>
                </div>
            </section>
        </div>
    </nav>
    );
}
