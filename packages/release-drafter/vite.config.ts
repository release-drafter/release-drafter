import { defineConfig } from 'vite-plus'
import { createWorkspaceConfig } from '../../vite.workspace.config.ts'

export const publicPackageConfig = createWorkspaceConfig(import.meta.dirname)

export default defineConfig(publicPackageConfig)
