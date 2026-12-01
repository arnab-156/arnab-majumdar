import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { usePathname } from 'next/navigation';
import { Navigation } from '../navigation';

jest.mock('next/navigation', () => ({
    usePathname: jest.fn(() => '/'),
}));

const mockedUsePathname = usePathname as jest.Mock;

beforeEach(() => {
    mockedUsePathname.mockReturnValue('/');
});

test('renders desktop navigation links and contact options', () => {
    render(<Navigation />);
    const desktop = within(screen.getByTestId('desktop-primary-nav'));

    expect(screen.getByTestId('desktop-primary-nav')).toHaveClass('max-lg:hidden');
    expect(desktop.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(desktop.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about');
    expect(desktop.getByRole('link', { name: /Experiences/i })).toHaveAttribute('href', '/experiences');
    expect(desktop.getByRole('link', { name: /NYU/i })).toHaveAttribute('href', '/nyu');
    expect(desktop.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact');

    const contactFooter = screen.getByTestId('contact-footer');
    expect(contactFooter).toHaveAttribute('hidden');
    expect(contactFooter).toHaveClass('hidden');
    expect(contactFooter).not.toBeVisible();
    expect(screen.getByText('contact information')).toBeInTheDocument();
    expect(screen.getByAltText('bluesky logo')).toBeInTheDocument();
    expect(screen.getByAltText('linkedin image')).toBeInTheDocument();
    expect(screen.getByAltText('instagram logo').closest('a')).toHaveAttribute('href', 'https://www.instagram.com/arnab_by_the_ocean');
    expect(screen.getByAltText('youtube logo').closest('a')).toHaveAttribute('href', 'https://www.youtube.com/arnab156');
    expect(screen.getByAltText('google calendar')).toBeInTheDocument();
});

describe('mobile tab bar', () => {
    const getBar = () => screen.getByTestId('mobile-primary-nav');

    test('shows icon tabs for Home, About, Career, NYU and Contact on mobile only', () => {
        render(<Navigation />);
        const bar = within(getBar());

        expect(getBar()).toHaveClass('lg:hidden', 'fixed', 'bottom-0');
        expect(bar.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
        expect(bar.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about');
        expect(bar.getByRole('link', { name: 'Career' })).toHaveAttribute('href', '/experiences');
        expect(bar.getByRole('link', { name: 'NYU' })).toHaveAttribute('href', '/nyu');
        expect(bar.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact');
        expect(bar.getByRole('link', { name: 'Contact' })).not.toHaveClass('max-md:hidden');

        // About uses the headshot, NYU uses the torch logo
        const images = getBar().querySelectorAll('img');
        const srcs = Array.from(images).map((img) => img.getAttribute('src') ?? '');
        expect(srcs.some((src) => src.includes('headshot'))).toBe(true);
        expect(srcs.some((src) => src.includes('nyu-torch'))).toBe(true);
    });

    test('orders tabs Home, Career, NYU, Contact with About rightmost', () => {
        render(<Navigation />);
        const labels = within(getBar()).getAllByRole('link').map((link) => link.textContent);
        expect(labels).toEqual(['Home', 'Career', 'NYU', 'Contact', 'About']);
    });

    test('marks the current route as the active tab', () => {
        mockedUsePathname.mockReturnValue('/experiences/some-role');
        render(<Navigation />);
        const bar = within(getBar());

        expect(bar.getByRole('link', { name: 'Career' })).toHaveAttribute('aria-current', 'page');
        expect(bar.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
        expect(bar.getByRole('link', { name: 'About' })).not.toHaveAttribute('aria-current');
    });

    test('only treats exact "/" as Home', () => {
        mockedUsePathname.mockReturnValue('/');
        render(<Navigation />);
        const bar = within(getBar());

        expect(bar.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
        expect(bar.getByRole('link', { name: 'NYU' })).not.toHaveAttribute('aria-current');
    });

    test('renders as a floating glass island pill with an active tab capsule', () => {
        mockedUsePathname.mockReturnValue('/nyu');
        render(<Navigation />);
        const wrapper = getBar();
        const island = screen.getByTestId('mobile-nav-island');
        const bar = within(island);

        expect(wrapper).toHaveClass('pointer-events-none');
        expect(island).toHaveClass('mobile-nav-island', 'pointer-events-auto', 'rounded-full');
        expect(bar.getByRole('link', { name: 'NYU' })).toHaveClass('mobile-nav-tab-active', 'rounded-full');
        expect(bar.getByRole('link', { name: 'Home' })).not.toHaveClass('mobile-nav-tab-active');
    });
});

describe('mobile tab bar hide-on-scroll', () => {
    const scrollTo = (y: number) => {
        act(() => {
            Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
            window.dispatchEvent(new Event('scroll'));
        });
    };

    beforeEach(() => {
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            cb(0);
            return 0;
        });
        Object.defineProperty(document.documentElement, 'scrollHeight', { value: 5000, configurable: true });
        Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
        Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('hides when scrolling down and reappears when scrolling up', () => {
        render(<Navigation />);
        const nav = screen.getByTestId('mobile-primary-nav');
        expect(nav).toHaveAttribute('data-hidden', 'false');

        scrollTo(400);
        expect(nav).toHaveAttribute('data-hidden', 'true');
        expect(nav).toHaveClass('translate-y-full');

        scrollTo(300);
        expect(nav).toHaveAttribute('data-hidden', 'false');
        expect(nav).toHaveClass('translate-y-0');
    });

    test('ignores tiny scroll jitters and stays visible near the top', () => {
        render(<Navigation />);
        const nav = screen.getByTestId('mobile-primary-nav');

        scrollTo(400);
        scrollTo(395);
        expect(nav).toHaveAttribute('data-hidden', 'true');

        scrollTo(1000);
        scrollTo(20);
        expect(nav).toHaveAttribute('data-hidden', 'false');
    });

    test('reveals the bar when a tab receives keyboard focus', () => {
        render(<Navigation />);
        const nav = screen.getByTestId('mobile-primary-nav');

        scrollTo(400);
        expect(nav).toHaveAttribute('data-hidden', 'true');

        act(() => {
            within(nav).getByRole('link', { name: 'Home' }).focus();
        });
        expect(nav).toHaveAttribute('data-hidden', 'false');
    });
});

describe('desktop navigation intro fade and half-height scroll behavior', () => {
    const scrollTo = (y: number) => {
        act(() => {
            Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
            window.dispatchEvent(new Event('scroll'));
        });
    };

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            cb(0);
            return 0;
        });
        Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    test('shows background and buttons on initial load, then fades out and reveals on hover', () => {
        render(<Navigation />);
        const nav = screen.getByTestId('desktop-primary-nav');
        const bg = screen.getByTestId('desktop-nav-bg');
        const links = screen.getByTestId('desktop-nav-links');

        // Revealed immediately on load
        expect(nav).toHaveAttribute('data-revealed', 'true');
        expect(bg).toHaveClass('opacity-100');
        expect(links).toHaveClass('opacity-100');

        // Fades out after intro timer
        act(() => {
            jest.advanceTimersByTime(2500);
        });
        expect(nav).toHaveAttribute('data-revealed', 'false');
        expect(bg).toHaveClass('opacity-0');
        expect(links).toHaveClass('opacity-0');

        // Hover brings background and buttons back
        fireEvent.mouseEnter(nav);
        expect(nav).toHaveAttribute('data-revealed', 'true');
        expect(bg).toHaveClass('opacity-100');
        expect(links).toHaveClass('opacity-100');

        // Leaving fades them out again
        fireEvent.mouseLeave(nav);
        expect(nav).toHaveAttribute('data-revealed', 'false');
        expect(bg).toHaveClass('opacity-0');
        expect(links).toHaveClass('opacity-0');
    });

    test('stays fixed at half height while scrolled and slides out on hover or focus', () => {
        render(<Navigation />);
        const nav = screen.getByTestId('desktop-primary-nav');

        act(() => {
            jest.advanceTimersByTime(2500);
        });
        expect(nav).toHaveClass('fixed', 'top-0', 'h-24', 'translate-y-0');
        expect(nav).toHaveAttribute('data-collapsed', 'false');

        // Scrolling tucks the bar to half height (-translate-y-1/2)
        scrollTo(300);
        expect(nav).toHaveAttribute('data-scrolled', 'true');
        expect(nav).toHaveAttribute('data-collapsed', 'true');
        expect(nav).toHaveClass('-translate-y-1/2');

        // Hover slides it out to full height and reveals buttons
        fireEvent.mouseEnter(nav);
        expect(nav).toHaveAttribute('data-collapsed', 'false');
        expect(nav).toHaveAttribute('data-revealed', 'true');
        expect(nav).toHaveClass('translate-y-0');

        // Leaving tucks it back to half height while still scrolled
        fireEvent.mouseLeave(nav);
        expect(nav).toHaveAttribute('data-collapsed', 'true');
        expect(nav).toHaveClass('-translate-y-1/2');

        // Keyboard focus also slides it out
        act(() => {
            within(nav).getByRole('link', { name: 'Home' }).focus();
        });
        expect(nav).toHaveAttribute('data-collapsed', 'false');
        expect(nav).toHaveClass('translate-y-0');
    });

    test('automatically unhovers and recedes ~3.5s after navigating to a different page without needing a click', () => {
        const { rerender } = render(<Navigation />);
        const nav = screen.getByTestId('desktop-primary-nav');

        act(() => {
            jest.advanceTimersByTime(2500);
        });
        expect(nav).toHaveAttribute('data-revealed', 'false');

        // User hovers and focuses a nav link (simulating clicking it)
        fireEvent.mouseEnter(nav, { clientX: 500, clientY: 40 });
        const aboutLink = within(nav).getByRole('link', { name: 'About' });
        act(() => {
            aboutLink.focus();
        });
        expect(nav).toHaveAttribute('data-revealed', 'true');
        expect(document.activeElement).toBe(aboutLink);

        // Route changes to /about while cursor and focus remain on the bar
        mockedUsePathname.mockReturnValue('/about');
        rerender(<Navigation />);

        // Still revealed briefly right after navigation
        act(() => {
            jest.advanceTimersByTime(2000);
        });
        expect(nav).toHaveAttribute('data-revealed', 'true');

        // Auto-recedes and unhovers after ~3.5s without requiring a click elsewhere
        act(() => {
            jest.advanceTimersByTime(1600);
        });
        expect(nav).toHaveAttribute('data-revealed', 'false');
        expect(document.activeElement).not.toBe(aboutLink);

        // Stationary mousemove does not re-trigger reveal, but intentional movement does
        fireEvent.mouseMove(nav, { clientX: 501, clientY: 40 });
        expect(nav).toHaveAttribute('data-revealed', 'false');

        fireEvent.mouseMove(nav, { clientX: 520, clientY: 40 });
        expect(nav).toHaveAttribute('data-revealed', 'true');
    });

    test('recedes immediately on mouse leave after navigating and cancels the pending auto-recede timer', () => {
        const { rerender } = render(<Navigation />);
        const nav = screen.getByTestId('desktop-primary-nav');

        act(() => {
            jest.advanceTimersByTime(2500);
        });

        fireEvent.mouseEnter(nav, { clientX: 500, clientY: 40 });
        act(() => {
            within(nav).getByRole('link', { name: 'About' }).focus();
        });

        mockedUsePathname.mockReturnValue('/about');
        rerender(<Navigation />);

        // Leaving immediately hides the bar (even though the link had focus)
        fireEvent.mouseLeave(nav);
        expect(nav).toHaveAttribute('data-revealed', 'false');

        // Re-entering before 3.5s should stay open past the old timer window
        fireEvent.mouseEnter(nav, { clientX: 500, clientY: 40 });
        act(() => {
            jest.advanceTimersByTime(4000);
        });
        expect(nav).toHaveAttribute('data-revealed', 'true');
    });
});
