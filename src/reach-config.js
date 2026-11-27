'use strict';
module.exports = {
  prefix: 'zovoStoryview',
  triesKey: 'zovoStoryview.proTrial',
  slot: '#protools',
  tools: [
    { id: 'auditStorybookConfig', title: 'Audit Storybook & UI config', command: 'zovoStoryview.auditStorybookConfig' },
    { id: 'diffStorybookConfigs', title: 'Compare two Storybook configs', command: 'zovoStoryview.diffStorybookConfigs' },
    { id: 'exportStorybookInventory', title: 'Export Storybook UI inventory', command: 'zovoStoryview.exportStorybookInventory' },
  ],
};
