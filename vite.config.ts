import { defineConfig } from "vite";
import path from "path";
import react from "@vitejs/plugin-react";
import fs from 'node:fs';

const getBasePath = () => {
  const raw = process.env.VITE_BASE_PATH || (process.env.GITHUB_ACTIONS ? '/yaygara/' : '/');
  if (raw === '/') return '/';
  return `/${raw.replace(/^\/+|\/+$/g, '')}/`;
};

function localizeHTMLPlugin(basePath: string) {
  const languages = ['en', 'tr'] as const;
  const baseUrl = 'https://yaygara.mertskaplan.com';

  const getLocalizedHtml = (baseHtml: string, lang: string) => {
    const localePath = path.resolve(__dirname, `public/locales/${lang}.json`);
    if (!fs.existsSync(localePath)) return baseHtml;

    const localeData = JSON.parse(fs.readFileSync(localePath, 'utf-8'));
    const seo = localeData.seo || {};

    let html = baseHtml;
    html = html.replace('<html lang="en">', `<html lang="${lang}">`);
    html = html.replace(
      /<title>[^<]*<\/title>/,
      `<title>${seo.title || 'Yaygara'}</title>`
    );
    html = html.replace(
      /<meta name="description" content="[^"]*">/,
      `<meta name="description" content="${seo.description || ''}">`
    );
    html = html.replace(
      /<meta property="og:title" content="[^"]*">/,
      `<meta property="og:title" content="${seo.ogTitle || ''}">`
    );
    html = html.replace(
      /<meta property="og:description" content="[^"]*">/,
      `<meta property="og:description" content="${seo.description || ''}">`
    );
    html = html.replace(
      /"description": "Fun party game based on narration and guessing, played by passing a single device among players."/,
      `"description": "${seo.schemaDescription || ''}"`
    );
    html = html.replace(/^\s*<link rel="(canonical|alternate)"[^>]*>\r?\n?/gm, '');

    const headEndIndex = html.indexOf('</head>');
    if (headEndIndex !== -1) {
      const seoTags = [
        `  <link rel="canonical" href="${baseUrl}/${lang}/">`,
        ...languages.map(l => `  <link rel="alternate" hreflang="${l}" href="${baseUrl}/${l}/">`),
        `  <link rel="alternate" hreflang="x-default" href="${baseUrl}/en/">`
      ].join('\n');

      html = html.slice(0, headEndIndex) + seoTags + '\n' + html.slice(headEndIndex);
    }
    return html;
  };

  return {
    name: 'localize-html-ssg',
    transformIndexHtml(html: string, ctx: any) {
      const url = ctx.originalUrl || ctx.url || '';
      const langMatch = url.match(/\/(en|tr)(\/|$)/);
      const lang = langMatch ? langMatch[1] : 'en';
      return getLocalizedHtml(html, lang);
    },
    async closeBundle() {
      const distPath = path.resolve(__dirname, 'dist');
      const indexPath = path.join(distPath, 'index.html');
      if (!fs.existsSync(indexPath)) return;

      const baseHtml = fs.readFileSync(indexPath, 'utf-8');
      for (const lang of languages) {
        const html = getLocalizedHtml(baseHtml, lang);
        const langDir = path.join(distPath, lang);
        if (!fs.existsSync(langDir)) {
          fs.mkdirSync(langDir, { recursive: true });
        }
        fs.writeFileSync(path.join(langDir, 'index.html'), html);
        console.log(`✅ Generated localized HTML for: ${lang}`);
      }
    }
  };
}

function generateDecksManifestPlugin() {
  const decksDir = path.resolve(__dirname, 'public/decks');
  const manifestPath = path.resolve(__dirname, 'public/decks-manifest.json');

  const getExistingManifest = (): any[] => {
    if (!fs.existsSync(manifestPath)) return [];
    try {
      const content = fs.readFileSync(manifestPath, 'utf-8');
      const parsed = JSON.parse(content);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const getManifestItemFilename = (item: any): string => {
    return typeof item === 'string' ? item : item?.filename || '';
  };

  const generateManifest = () => {
    if (!fs.existsSync(decksDir)) return;

    const existingManifest = getExistingManifest();
    let filesOnDisk = fs.readdirSync(decksDir).filter(f => f.endsWith('.json'));

    const updatedManifest: string[] = [];
    for (const item of existingManifest) {
      const filename = getManifestItemFilename(item);
      const index = filesOnDisk.indexOf(filename);
      if (index > -1) {
        filesOnDisk.splice(index, 1);
        updatedManifest.push(filename);
      }
    }

    const finalManifest = [...updatedManifest, ...filesOnDisk];
    fs.writeFileSync(manifestPath, JSON.stringify(finalManifest, null, 2));
    console.log('✅ Updated simplified decks-manifest.json (preserved order)');
  };

  return {
    name: 'generate-decks-manifest',
    buildStart() {
      generateManifest();
    },
    handleHotUpdate({ file, server }: { file: string; server: any }) {
      if (file.includes('/public/decks/') && file.endsWith('.json')) {
        generateManifest();
        server.ws.send({ type: 'full-reload' });
      }
    }
  };
}

function generateAssetsManifestPlugin(basePath: string) {
  return {
    name: 'generate-assets-manifest',
    async closeBundle() {
      const distPath = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distPath)) return;

      const getFilesRecursively = (dir: string): string[] => {
        const files: string[] = [];
        const items = fs.readdirSync(dir, { withFileTypes: true });
        for (const item of items) {
          const res = path.resolve(dir, item.name);
          if (item.isDirectory()) {
            files.push(...getFilesRecursively(res));
          } else {
            files.push(res);
          }
        }
        return files;
      };

      const prefix = basePath === '/' ? '' : basePath.replace(/\/$/, '');
      const allFiles = getFilesRecursively(distPath);
      const relativeFiles = allFiles
        .map(file => path.relative(distPath, file))
        .filter(file => {
          const excluded = [
            'service-worker.js',
            'assets-manifest.json',
            'decks-manifest.json',
            'index.html'
          ];
          return !excluded.includes(file) && !file.endsWith('.map');
        })
        .map(file => `${prefix}/${file.replace(/\\/g, '/')}`);

      fs.writeFileSync(
        path.join(distPath, 'assets-manifest.json'),
        JSON.stringify(relativeFiles, null, 2)
      );
      console.log('✅ Generated assets-manifest.json');
    }
  };
}

function versionInjectorPlugin(basePath: string) {
  return {
    name: 'version-injector',
    configureServer(server: any) {
      const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));
      const version = pkg.version;

      server.middlewares.use((req: any, res: any, next: any) => {
        const cleanUrl = (req.url || '').split('?')[0];
        if (cleanUrl === `${basePath}service-worker.js` || cleanUrl === '/service-worker.js') {
          const filePath = path.resolve(__dirname, 'public/service-worker.js');
          if (fs.existsSync(filePath)) {
            let content = fs.readFileSync(filePath, 'utf-8');
            content = content.replace(/__APP_VERSION__/g, version);
            res.setHeader('Content-Type', 'application/javascript');
            res.end(content);
            return;
          }
        }
        if (cleanUrl === `${basePath}manifest.json` || cleanUrl === '/manifest.json') {
          const filePath = path.resolve(__dirname, 'public/manifest.json');
          if (fs.existsSync(filePath)) {
            let content = fs.readFileSync(filePath, 'utf-8');
            content = content.replace(/__APP_VERSION__/g, version);
            res.setHeader('Content-Type', 'application/json');
            res.end(content);
            return;
          }
        }
        next();
      });
    },
    async closeBundle() {
      const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));
      const version = pkg.version;
      const distPath = path.resolve(__dirname, 'dist');
      const files = ['service-worker.js', 'manifest.json'];

      for (const file of files) {
        const publicPath = path.resolve(__dirname, 'public', file);
        const distFilePath = path.resolve(distPath, file);

        if (fs.existsSync(publicPath)) {
          let content = fs.readFileSync(publicPath, 'utf-8');
          content = content.replace(/__APP_VERSION__/g, version);
          fs.writeFileSync(distFilePath, content, 'utf-8');
          console.log(`✅ Version injected into dist/${file}: ${version}`);
        }
      }
    }
  };
}

export default () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));
  const basePath = getBasePath();

  return defineConfig({
    base: basePath,
    plugins: [
      react(),
      localizeHTMLPlugin(basePath),
      generateDecksManifestPlugin(),
      generateAssetsManifestPlugin(basePath),
      versionInjectorPlugin(basePath),
    ],
    build: {
      minify: true,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-framer': ['framer-motion'],
            'vendor-radix': [
              '@radix-ui/react-dialog',
              '@radix-ui/react-alert-dialog',
              '@radix-ui/react-scroll-area',
              '@radix-ui/react-slider',
              '@radix-ui/react-slot'
            ],
            'vendor-utils': ['zustand', 'lucide-react', 'clsx', 'tailwind-merge']
          }
        },
      },
    },
    css: {
      devSourcemap: true,
    },
    server: {
      allowedHosts: true,
      port: 3000,
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    optimizeDeps: {
      include: ["react", "react-dom", "react-router-dom"],
      force: true,
    },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    cacheDir: "node_modules/.vite",
  });
};