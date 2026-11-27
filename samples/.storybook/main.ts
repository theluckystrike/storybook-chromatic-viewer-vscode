import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['**/*.stories.@(ts|tsx)', '../src/**/*.mdx'],
  addons: [
    '@storybook/addon-essentials',
    '@storybook/addon-interactions',
  ],
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  core: {
    disableTelemetry: false,
  },
};

export default config;
