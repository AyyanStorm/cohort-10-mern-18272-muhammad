import { render } from '@testing-library/react';

import ShaderBackdrop from '../components/ShaderBackdrop.jsx';

describe('ShaderBackdrop', () => {
  const originalGpu = navigator.gpu;

  afterEach(() => {
    if (originalGpu === undefined) {
      delete navigator.gpu;
    } else {
      Object.defineProperty(navigator, 'gpu', { configurable: true, value: originalGpu });
    }
  });

  it('renders nothing and leaves the CSS background visible when WebGPU is unavailable', () => {
    delete navigator.gpu;
    const { container } = render(<ShaderBackdrop />);
    expect(container).toBeEmptyDOMElement();
  });

  it('stays hidden when the user prefers reduced motion', () => {
    const requestAdapter = jest.fn();
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter },
    });
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = jest.fn().mockReturnValue({
      matches: true,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    });

    const { container } = render(<ShaderBackdrop />);
    expect(container).toBeEmptyDOMElement();
    expect(requestAdapter).not.toHaveBeenCalled();

    window.matchMedia = originalMatchMedia;
  });
});
