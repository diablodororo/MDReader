#!/usr/bin/env node

// CLI 入口：md-reader file1.md file2.md
// 透過 electron 啟動主程式並傳入檔案路徑

const { execFile } = require('child_process');
const path = require('path');

const electronPath = require('electron');
const appPath = path.join(__dirname);
const files = process.argv.slice(2);

const child = execFile(electronPath, [appPath, ...files], { detached: true, stdio: 'ignore' });
child.unref();
