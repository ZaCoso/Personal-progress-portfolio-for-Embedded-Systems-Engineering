import { ElectronicsRoadmap } from './components/ElectronicsRoadmap'
import { Hero } from './components/Hero'
import { Layout } from './components/Layout'
import { ProjectsSection } from './components/ProjectsSection'
import { ReadingConstellation } from './components/ReadingConstellation'
import { books } from './data/books'
import { roadmapFields } from './data/roadmapFields'

function App() {
  return (
    <Layout>
      <Hero />
      <ReadingConstellation books={books} />
      <ElectronicsRoadmap books={books} fields={roadmapFields} />
      <ProjectsSection />
    </Layout>
  )
}

export default App
