"""Subcategories for importer/tag_subcategories.py. What goes where: importer/subcategories/README.md.

NAMES[comp][subject] lists the subcategories. The site's list (SUBCATEGORY_ORDER in js/questions.js) has to have
the same names; a test checks every subcategory in the banks is there.
"""

NAMES = {
    'sb': {
        'Mathematics': [
            'Algebra', 'Sequences & Series', 'Geometry', 'Trigonometry', 'Calculus', 'Counting & Combinatorics',
            'Probability & Statistics', 'Number Theory', 'Linear Algebra & Vectors', 'Logic & Higher Math'],
        'Biology': [
            'Cell Biology', 'Biochemistry', 'Genetics & Molecular Biology', 'Anatomy & Physiology',
            'Nervous System & Senses', 'Immunology', 'Microbiology', 'Botany', 'Zoology', 'Ecology',
            'Evolution & Classification'],
        'Chemistry': [
            'Atomic Structure & Periodicity', 'Nuclear Chemistry', 'Bonding & Molecular Structure',
            'Elements & Inorganic Chemistry', 'Organic Chemistry', 'Stoichiometry & Reactions',
            'Gases, Solutions & Phases', 'Thermochemistry', 'Kinetics & Equilibrium', 'Acids & Bases',
            'Electrochemistry', 'Lab & Analytical Chemistry'],
        'Physics': [
            'Motion & Forces', 'Energy & Momentum', 'Rotation', 'Fluids', 'Thermodynamics',
            'Waves, Sound & Oscillations', 'Optics', 'Electricity & Magnetism', 'Circuits & Electronics',
            'Quantum & Relativity', 'Nuclear & Particle Physics'],
        'Earth and Space': [
            'Stars & Nebulae', 'Galaxies & Cosmology', 'Solar System & Planets', 'Observing & Space Exploration',
            'Rocks & Minerals', 'Landforms & Surface Processes', 'Tectonics, Volcanoes & Earthquakes',
            'Earth History & Fossils', 'Weather & Climate', 'Oceans'],
        'Energy': [
            'Energy Sources & Grid', 'Nuclear & Particle Physics', 'Materials & Batteries', 'Biology', 'Chemistry',
            'Physics', 'Computing & AI', 'Earth, Space & Environment', 'Mathematics'],
        'Computer Science': [
            'Algorithms & Theory', 'AI & Machine Learning', 'Hardware & Systems', 'Programming & Software',
            'Networks & Security'],
    },
    'osb': {
        'Biology': [
            'Fish & Sharks', 'Mammals, Reptiles & Birds', 'Invertebrates', 'Plankton, Algae & Microbes',
            'Ecology & Habitats'],
        'Chemistry': [
            'Seawater Composition', 'Gases, Carbon & Acidification', 'Nutrients & Cycles', 'Pollution & Contaminants'],
        'Geology': [
            'Plate Tectonics & Seafloor', 'Marine Sediments', 'Coasts & Shorelines',
            'Rocks, Minerals & Earth History'],
        'Physical Oceanography': [
            'Waves & Tides', 'Currents & Circulation', 'Atmosphere & Climate', 'Seawater Properties, Light & Ice'],
        'Technology': [
            'Ships, Submersibles & Vehicles', 'Instruments & Sensors', 'Satellites & Remote Sensing',
            'Energy & Engineering'],
        'Social Sciences': [
            'History & Exploration', 'Law & Policy', 'Fisheries & Economics', 'Environment & Society'],
    },
}
