import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import ContactPage from '../contact/page';

jest.mock('../hero.module.css', () => ({}));
jest.mock('../contact/contact-carousel', () => ({
    ContactCarousel: () => <div data-testid="contact-carousel" />,
}));

test('renders social links including Instagram and YouTube on the contact page', () => {
    render(<ContactPage />);

    expect(screen.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
        'href',
        'https://www.linkedin.com/in/arnab156/'
    );
    expect(screen.getByRole('link', { name: 'Bluesky' })).toHaveAttribute(
        'href',
        'https://bsky.app/profile/thisisarnab.bsky.social'
    );
    expect(screen.getByRole('link', { name: 'Instagram' })).toHaveAttribute(
        'href',
        'https://www.instagram.com/arnab_by_the_ocean'
    );
    expect(screen.getByRole('link', { name: 'YouTube' })).toHaveAttribute(
        'href',
        'https://www.youtube.com/arnab156'
    );
});
