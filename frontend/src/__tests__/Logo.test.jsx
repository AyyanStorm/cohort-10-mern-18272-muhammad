import { render, screen } from '@testing-library/react';

import Logo from '../components/Logo.jsx';

describe('Logo', () => {
  it('renders the MemoSpace wordmark and theme-aware logo marks', () => {
    const { container } = render(<Logo />);

    expect(screen.getByText('MemoSpace')).toBeInTheDocument();
    const mark = container.querySelector('.logo__mark--dark');
    expect(mark).toHaveAttribute('src', '/logo-mark-dark.png');
    expect(mark).toHaveAttribute('alt', '');
    const lightMark = container.querySelector('.logo__mark--light');
    expect(lightMark).toHaveAttribute('src', '/logo-mark-light.png');
    expect(lightMark).toHaveAttribute('alt', '');
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it('can render the mark without the wordmark', () => {
    const { container } = render(<Logo showWordmark={false} />);

    expect(container.querySelector('.logo__mark--dark')).toBeInTheDocument();
    expect(container.querySelector('.logo__mark--light')).toBeInTheDocument();
    expect(screen.queryByText('MemoSpace')).not.toBeInTheDocument();
  });
});
