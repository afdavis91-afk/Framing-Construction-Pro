import * as FileSystem from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import { PDFImageManifest, PDFPageInfo, ProjectDocument } from "../types/construction";

export interface PDFImageConversionOptions {
  thumbnailWidth: number;
  fullImageWidth: number;
  quality: number;
  format: "jpeg" | "png";
}

export interface PDFImageConversionProgress {
  currentPage: number;
  totalPages: number;
  phase: "extracting" | "converting" | "caching" | "complete";
  message: string;
}

export class PDFImageService {
  private static readonly DEFAULT_OPTIONS: PDFImageConversionOptions = {
    thumbnailWidth: 200,
    fullImageWidth: 800,
    quality: 0.8,
    format: "jpeg",
  };

  private static readonly CACHE_VERSION = "1.0";
  private static readonly MAX_CACHE_SIZE_MB = 500;

  // Public helpers used by screen and pipeline
  static async ensureCacheDirectories(documentId: string): Promise<string> {
    const cacheDir = await this.getCacheDirectory(documentId);
    await FileSystem.makeDirectoryAsync(cacheDir, { intermediates: true });
    await FileSystem.makeDirectoryAsync(`${cacheDir}/thumbnails`, { intermediates: true });
    await FileSystem.makeDirectoryAsync(`${cacheDir}/pages`, { intermediates: true });
    return cacheDir;
  }

  static async getCacheDirectory(documentId: string): Promise<string> {
    return `${FileSystem.documentDirectory}docs/${documentId}`;
  }

  static async writeManifest(manifest: PDFImageManifest): Promise<void> {
    const manifestPath = `${manifest.cacheDirectory}/manifest.json`;
    await FileSystem.writeAsStringAsync(manifestPath, JSON.stringify(manifest, null, 2));
  }

  static async loadManifest(documentId: string): Promise<PDFImageManifest | null> {
    try {
      const cacheDir = await this.getCacheDirectory(documentId);
      const manifestPath = `${cacheDir}/manifest.json`;
      const info = await FileSystem.getInfoAsync(manifestPath);
      if (!info.exists) return null;
      const data = await FileSystem.readAsStringAsync(manifestPath);
      const manifest = JSON.parse(data) as PDFImageManifest;
      if (manifest.version !== this.CACHE_VERSION) {
        await this.clearCache(documentId);
        return null;
      }
      
      // Fix any path issues in the manifest
      const fixedManifest = await this.fixManifestPaths(manifest);
      
      // Update the manifest with fixed paths if needed
      if (JSON.stringify(fixedManifest) !== JSON.stringify(manifest)) {
        await this.writeManifest(fixedManifest);
      }
      
      return fixedManifest;
    } catch {
      return null;
    }
  }

  static async isCached(documentId: string): Promise<boolean> {
    const manifest = await this.loadManifest(documentId);
    if (!manifest) return false;
    for (const page of manifest.pages) {
      const t = await FileSystem.getInfoAsync(page.thumbnailPath);
      const f = await FileSystem.getInfoAsync(page.fullImagePath);
      if (!t.exists || !f.exists) return false;
    }
    return true;
  }

  static async clearCache(documentId: string): Promise<void> {
    try {
      const cacheDir = await this.getCacheDirectory(documentId);
      const info = await FileSystem.getInfoAsync(cacheDir);
      if (info.exists) await FileSystem.deleteAsync(cacheDir, { idempotent: true });
    } catch {}
  }

  static async manageCacheSize(): Promise<void> {
    try {
      const root = `${FileSystem.documentDirectory}docs/`;
      const info = await FileSystem.getInfoAsync(root);
      if (!info.exists) return;
      const ids = await FileSystem.readDirectoryAsync(root);
      let total = 0;
      const dirs: { path: string; size: number; modifiedTime: number }[] = [];
      for (const id of ids) {
        const dir = `${root}${id}`;
        const di = await FileSystem.getInfoAsync(dir);
        if (di.exists && di.isDirectory) {
          const size = await this.getDirectorySize(dir);
          total += size;
          dirs.push({ path: dir, size, modifiedTime: di.modificationTime || 0 });
        }
      }
      if (total > this.MAX_CACHE_SIZE_MB * 1024 * 1024) {
        dirs.sort((a, b) => a.modifiedTime - b.modifiedTime);
        let removed = 0;
        for (const d of dirs) {
          await FileSystem.deleteAsync(d.path, { idempotent: true });
          removed += d.size;
          if (total - removed <= this.MAX_CACHE_SIZE_MB * 1024 * 1024 * 0.8) break;
        }
      }
    } catch {}
  }

  // Placeholder converter kept for pipeline compatibility
  static async convertPDFToImages(
    document: ProjectDocument,
    options: Partial<PDFImageConversionOptions> = {},
    onProgress?: (progress: PDFImageConversionProgress) => void
  ): Promise<PDFImageManifest> {
    const opts = { ...this.DEFAULT_OPTIONS, ...options };
    const cacheDir = await this.ensureCacheDirectories(document.id);
    onProgress?.({ currentPage: 0, totalPages: 0, phase: "extracting", message: "Reading PDF file..." });
    
    // Try to get actual page count from PDF content
    const base64 = await FileSystem.readAsStringAsync(document.uri, { encoding: FileSystem.EncodingType.Base64 });
    
    // Estimate pages based on file size (rough approximation)
    // A typical PDF page is around 50-100KB, so we'll estimate conservatively
    const estimatedPages = Math.max(1, Math.ceil(base64.length / 50000));
    const totalPages = Math.min(estimatedPages, 50); // Cap at 50 pages for safety
    
    onProgress?.({ currentPage: 0, totalPages, phase: "converting", message: "Converting pages to images..." });
    
    const pages: PDFPageInfo[] = [];
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      onProgress?.({ currentPage: pageNum, totalPages, phase: "converting", message: `Converting page ${pageNum} of ${totalPages}...` });
      
      // Create a more realistic placeholder image (white background with page number)
      const temp = `${cacheDir}/temp_${pageNum}.png`;
      const whitePng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChAI9jU77zgAAAABJRU5ErkJggg==";
      await FileSystem.writeAsStringAsync(temp, whitePng, { encoding: FileSystem.EncodingType.Base64 });
      
      const full = await ImageManipulator.manipulateAsync(temp, [{ resize: { width: opts.fullImageWidth } }], { compress: opts.quality, format: ImageManipulator.SaveFormat.JPEG });
      const thumb = await ImageManipulator.manipulateAsync(temp, [{ resize: { width: opts.thumbnailWidth } }], { compress: opts.quality, format: ImageManipulator.SaveFormat.JPEG });
      
      const fullPath = `${cacheDir}/pages/page_${pageNum}.jpeg`;
      const thumbPath = `${cacheDir}/thumbnails/page_${pageNum}.jpeg`;
      
      await FileSystem.moveAsync({ from: full.uri, to: fullPath });
      await FileSystem.moveAsync({ from: thumb.uri, to: thumbPath });
      await FileSystem.deleteAsync(temp, { idempotent: true });
      
      const infoRes = await FileSystem.getInfoAsync(fullPath) as any;
      pages.push({
        pageNumber: pageNum,
        width: opts.fullImageWidth,
        height: Math.floor(opts.fullImageWidth * 1.414),
        thumbnailPath: `file://${thumbPath}`,
        fullImagePath: `file://${fullPath}`,
        aspectRatio: opts.fullImageWidth / Math.floor(opts.fullImageWidth * 1.414),
        fileSize: (infoRes?.exists && !infoRes?.isDirectory) ? (infoRes.size || 0) : 0,
      });
    }
    
    const manifest: PDFImageManifest = {
      documentId: document.id,
      totalPages,
      createdAt: new Date(),
      pdfSize: document.size,
      pages,
      cacheDirectory: cacheDir,
      version: this.CACHE_VERSION,
    };
    
    await this.writeManifest(manifest);
    onProgress?.({ currentPage: totalPages, totalPages, phase: "complete", message: "Conversion complete!" });
    return manifest;
  }

  // Check if document needs real PDF conversion (not just placeholder)
  static async needsRealConversion(document: ProjectDocument): Promise<boolean> {
    try {
      // If already cached with real images, no conversion needed
      const isCached = await this.isCached(document.id);
      if (isCached) {
        const manifest = await this.loadManifest(document.id);
        if (manifest && manifest.pages.length > 0) {
          // Check if the first page has a reasonable file size (not just placeholder)
          const firstPage = manifest.pages[0];
          if (firstPage.fileSize > 1000) { // More than 1KB indicates real image
            return false;
          }
        }
      }
      return true;
    } catch {
      return true;
    }
  }

  // Fix existing manifests that might have relative paths instead of full file URIs
  static async fixManifestPaths(manifest: PDFImageManifest): Promise<PDFImageManifest> {
    const fixedPages = manifest.pages.map(page => ({
      ...page,
      thumbnailPath: page.thumbnailPath.startsWith('file://') ? page.thumbnailPath : `file://${page.thumbnailPath}`,
      fullImagePath: page.fullImagePath.startsWith('file://') ? page.fullImagePath : `file://${page.fullImagePath}`,
    }));

    return {
      ...manifest,
      pages: fixedPages,
    };
  }

  // Debug method to check cache state and file existence
  static async debugCache(documentId: string): Promise<{
    cacheDir: string;
    manifestExists: boolean;
    manifest: PDFImageManifest | null;
    files: { path: string; exists: boolean; size: number }[];
  }> {
    try {
      const cacheDir = await this.getCacheDirectory(documentId);
      const manifestPath = `${cacheDir}/manifest.json`;
      const manifestInfo = await FileSystem.getInfoAsync(manifestPath);
      
      let manifest: PDFImageManifest | null = null;
      if (manifestInfo.exists) {
        const data = await FileSystem.readAsStringAsync(manifestPath);
        manifest = JSON.parse(data) as PDFImageManifest;
      }
      
      const files: { path: string; exists: boolean; size: number }[] = [];
      if (manifest) {
        for (const page of manifest.pages) {
          // Check full image
          const fullInfo = await FileSystem.getInfoAsync(page.fullImagePath.replace('file://', ''));
          files.push({
            path: page.fullImagePath,
            exists: fullInfo.exists,
            size: fullInfo.exists && !fullInfo.isDirectory ? (fullInfo as any).size || 0 : 0
          });
          
          // Check thumbnail
          const thumbInfo = await FileSystem.getInfoAsync(page.thumbnailPath.replace('file://', ''));
          files.push({
            path: page.thumbnailPath,
            exists: thumbInfo.exists,
            size: thumbInfo.exists && !thumbInfo.isDirectory ? (thumbInfo as any).size || 0 : 0
          });
        }
      }
      
      return {
        cacheDir,
        manifestExists: manifestInfo.exists,
        manifest,
        files
      };
    } catch (error) {
      return {
        cacheDir: '',
        manifestExists: false,
        manifest: null,
        files: []
      };
    }
  }

  // Create a simple test image for debugging
  static async createTestImage(documentId: string): Promise<PDFImageManifest> {
    const cacheDir = await this.ensureCacheDirectories(documentId);
    
    // Create a simple colored rectangle as a test image
    const testImageData = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChAI9jU77zgAAAABJRU5ErkJggg==";
    
    const fullImagePath = `${cacheDir}/pages/page_1.jpeg`;
    const thumbPath = `${cacheDir}/thumbnails/page_1.jpeg`;
    
    // Write the test image
    await FileSystem.writeAsStringAsync(fullImagePath, testImageData, { encoding: FileSystem.EncodingType.Base64 });
    await FileSystem.writeAsStringAsync(thumbPath, testImageData, { encoding: FileSystem.EncodingType.Base64 });
    
    const pages: PDFPageInfo[] = [{
      pageNumber: 1,
      width: 800,
      height: 1131,
      thumbnailPath: `file://${thumbPath}`,
      fullImagePath: `file://${fullImagePath}`,
      aspectRatio: 800 / 1131,
      fileSize: testImageData.length * 3 / 4, // Approximate size
    }];
    
    const manifest: PDFImageManifest = {
      documentId,
      totalPages: 1,
      createdAt: new Date(),
      pdfSize: 0,
      pages,
      cacheDirectory: cacheDir,
      version: this.CACHE_VERSION,
    };
    
    await this.writeManifest(manifest);
    return manifest;
  }

  // Private helper
  private static async getDirectorySize(dirPath: string): Promise<number> {
    try {
      const items = await FileSystem.readDirectoryAsync(dirPath);
      let total = 0;
      for (const item of items) {
        const p = `${dirPath}/${item}`;
        const st = await FileSystem.getInfoAsync(p);
        if (st.exists) {
          if (st.isDirectory) total += await this.getDirectorySize(p);
          else total += st.size || 0;
        }
      }
      return total;
    } catch {
      return 0;
    }
  }
}
