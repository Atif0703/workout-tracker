import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// The 1 second default is too short for findBy and waitFor on a busy machine.
configure({ asyncUtilTimeout: 5000 })

afterEach(cleanup)
