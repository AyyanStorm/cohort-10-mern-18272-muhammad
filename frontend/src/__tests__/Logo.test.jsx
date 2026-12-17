import { render, screen } from '@testing-library/react';

import Logo from '../components/Logo.jsx';

describe('Logo', () => {
  it('renders the MemoSpace wordmark and a theme-token-driven mark', () => {
    const { container } = render(<Logo />);

    expect(screen.getByText('MemoSpace')).toBeInTheDocument();
    const paths = container.querySelectorAll('svg path');
    expect(paths.length).toBeGreaterThan(0);
    expect(paths[0]).toHaveAttribute('fill', 'var(--logo-face)');
    expect(paths[1]).toHaveAttribute('fill', 'var(--logo-fold)');
  });

  it('can render the mark without the wordmark', () => {
    const { container } = render(<Logo showWordmark={false} />);

    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(screen.queryByText('MemoSpace')).not.toBeInTheDocument();
  });
});
