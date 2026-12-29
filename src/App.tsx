import { useLayoutEffect } from 'react'
import { Hero } from './components/Hero'
import { Layout } from './components/Layout'
import { ProjectsSection } from './components/ProjectsSection'
import { ReadingConstellation } from './components/ReadingConstellation'
import { books } from './data/books'

function App() {
  useLayoutEffect(() => {
    if (window.location.hash === '#reading-roadmap' || window.location.hash === '#constellation') {
      document.getElementById('reading-roadmap')?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }, [])

  return (
    <Layout>
      <Hero />
      <ReadingConstellation books={books} />
      <ProjectsSection />
    </Layout>
  )
}

export default App
