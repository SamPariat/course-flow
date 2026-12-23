import type { ReceivedSyllabus, SubjectId, Unit } from '../types/models'

/**
 * Syllabus documents the owner has already supplied, kept word for word.
 * They are imported once for a new browser or a new account (store/seed.ts), for subjects that have
 * no syllabus yet. Every unit, topic and subtopic below is copied exactly from `rawText`
 * (checked by scripts/verify-syllabi.ts). Unit ids are fixed, so questions from the owner's books can link to them.
 */

interface TSpec { t: string; n?: string; g?: string; subs?: string[]; src: string; flags?: string[] }
interface USpec { label: string; title: string; hours?: string; src: string; topics: TSpec[] }

function build(docId: string, units: USpec[]): Unit[] {
  return units.map((u, i) => {
    const uid = `${docId}-u${i + 1}`
    return {
      id: uid,
      label: u.label,
      title: u.title,
      hours: u.hours,
      origin: 'syllabus' as const,
      source: { docId, text: u.src },
      topics: u.topics.map((t, j) => {
        const tid = `${uid}-t${j + 1}`
        return {
          id: tid,
          number: t.n,
          title: t.t,
          group: t.g,
          origin: 'syllabus' as const,
          source: { docId, text: t.src },
          flags: t.flags,
          subtopics: (t.subs ?? []).map((s, k) => ({ id: `${tid}-s${k + 1}`, title: s, origin: 'syllabus' as const, source: { docId, text: t.src } })),
        }
      }),
    }
  })
}

/** Topics listed one after another in a sentence, all under the same group and source. */
function list(g: string | undefined, src: string, items: string[]): TSpec[] {
  return items.map((t) => ({ t, g, src }))
}

const PARAGRAPH_METHOD =
  'The syllabus is written as paragraphs, so it was structured like this: a heading printed before a colon or a dash ' +
  '(for example “Process management:” or “CPU scheduling –”) became the group label shown above its topics; each item in the list ' +
  'after it became a topic, word for word; and where an item has its own dash or list (for example “Processes – concept, …”), ' +
  'that list became the topic’s subtopics. Nothing was reworded, added or left out. Check the flagged items against your copy.'

/* --------------------------------------------------------------------------- OS */

const OS_RAW = `Unit I
Overview of Operating systems – structure, operations, components, types, services, user interfaces. System
calls, system programs, system boot.
Process management: Processes – concept, process scheduling, operations on processes, interprocess
communications. Threads – single and multi-threaded processes.
Unit II
CPU scheduling – criteria, types of algorithms, multiple-processor scheduling.
Process synchronization – critical-section problem (CSP), conditions of CSP, semaphores, classic
synchronization problems, monitors.
Unit III
Deadlocks – characterization, deadlock prevention, deadlock avoidance, deadlock detection, prevention,
avoidance, recovery from deadlock.
Memory management – Objective and functions, Simple monitor resident program, overlays- swapping, Main
memory – memory allocation schemes, paging, segmentation. Virtual memory concept– demand paging, page
interrupt fault, page replacement algorithms, segmentation – simple, multilevel, segmentation with paging, frame
allocation, thrashing.
Unit IV
Storage management – File system, files and directories, structure and implementation of file systems, mounting
and unmounting, storage allocation methods, free-space management. Disk – structure, scheduling, management.
Unit V
I/O management – I/O hardware, I/O interface, kernel I/O subsystem.
Protection and security – Access matrix, security threats.
Case studies of latest operating systems.`

const OS_DUP = 'The syllabus lists this twice in the same sentence (also as “deadlock prevention” / “deadlock avoidance”). Both are kept.'

const OS_UNITS = build('os-pdf', [
  {
    label: 'Unit I', title: '',
    src: 'Overview of Operating systems – structure, operations, components, types, services, user interfaces. System calls, system programs, system boot. Process management: Processes – concept, process scheduling, operations on processes, interprocess communications. Threads – single and multi-threaded processes.',
    topics: [
      ...list('Overview of Operating systems', 'Overview of Operating systems – structure, operations, components, types, services, user interfaces.',
        ['structure', 'operations', 'components', 'types', 'services', 'user interfaces']),
      ...list(undefined, 'System calls, system programs, system boot.', ['System calls', 'system programs', 'system boot']),
      { t: 'Processes', g: 'Process management', subs: ['concept', 'process scheduling', 'operations on processes', 'interprocess communications'],
        src: 'Process management: Processes – concept, process scheduling, operations on processes, interprocess communications.' },
      { t: 'Threads', g: 'Process management', subs: ['single and multi-threaded processes'], src: 'Threads – single and multi-threaded processes.' },
    ],
  },
  {
    label: 'Unit II', title: '',
    src: 'CPU scheduling – criteria, types of algorithms, multiple-processor scheduling. Process synchronization – critical-section problem (CSP), conditions of CSP, semaphores, classic synchronization problems, monitors.',
    topics: [
      ...list('CPU scheduling', 'CPU scheduling – criteria, types of algorithms, multiple-processor scheduling.',
        ['criteria', 'types of algorithms', 'multiple-processor scheduling']),
      ...list('Process synchronization', 'Process synchronization – critical-section problem (CSP), conditions of CSP, semaphores, classic synchronization problems, monitors.',
        ['critical-section problem (CSP)', 'conditions of CSP', 'semaphores', 'classic synchronization problems', 'monitors']),
    ],
  },
  {
    label: 'Unit III', title: '',
    src: 'Deadlocks – characterization, deadlock prevention, deadlock avoidance, deadlock detection, prevention, avoidance, recovery from deadlock. Memory management – Objective and functions, Simple monitor resident program, overlays- swapping, Main memory – memory allocation schemes, paging, segmentation. Virtual memory concept– demand paging, page interrupt fault, page replacement algorithms, segmentation – simple, multilevel, segmentation with paging, frame allocation, thrashing.',
    topics: [
      ...list('Deadlocks', 'Deadlocks – characterization, deadlock prevention, deadlock avoidance, deadlock detection, prevention, avoidance, recovery from deadlock.',
        ['characterization', 'deadlock prevention', 'deadlock avoidance', 'deadlock detection']),
      { t: 'prevention', g: 'Deadlocks', src: 'Deadlocks – characterization, deadlock prevention, deadlock avoidance, deadlock detection, prevention, avoidance, recovery from deadlock.', flags: [OS_DUP] },
      { t: 'avoidance', g: 'Deadlocks', src: 'Deadlocks – characterization, deadlock prevention, deadlock avoidance, deadlock detection, prevention, avoidance, recovery from deadlock.', flags: [OS_DUP] },
      { t: 'recovery from deadlock', g: 'Deadlocks', src: 'Deadlocks – characterization, deadlock prevention, deadlock avoidance, deadlock detection, prevention, avoidance, recovery from deadlock.' },
      ...list('Memory management', 'Memory management – Objective and functions, Simple monitor resident program, overlays- swapping, Main memory – memory allocation schemes, paging, segmentation.',
        ['Objective and functions', 'Simple monitor resident program', 'overlays- swapping']),
      { t: 'Main memory', g: 'Memory management', subs: ['memory allocation schemes', 'paging', 'segmentation'], src: 'Main memory – memory allocation schemes, paging, segmentation.' },
      ...list('Virtual memory concept', 'Virtual memory concept– demand paging, page interrupt fault, page replacement algorithms, segmentation – simple, multilevel, segmentation with paging, frame allocation, thrashing.',
        ['demand paging', 'page interrupt fault', 'page replacement algorithms']),
      { t: 'segmentation', g: 'Virtual memory concept', subs: ['simple', 'multilevel', 'segmentation with paging'],
        src: 'Virtual memory concept– demand paging, page interrupt fault, page replacement algorithms, segmentation – simple, multilevel, segmentation with paging, frame allocation, thrashing.',
        flags: ['The syllabus does not mark where the list after “segmentation –” ends. “frame allocation” and “thrashing” were read as virtual-memory topics, not as kinds of segmentation.'] },
      ...list('Virtual memory concept', 'Virtual memory concept– demand paging, page interrupt fault, page replacement algorithms, segmentation – simple, multilevel, segmentation with paging, frame allocation, thrashing.',
        ['frame allocation', 'thrashing']),
    ],
  },
  {
    label: 'Unit IV', title: '',
    src: 'Storage management – File system, files and directories, structure and implementation of file systems, mounting and unmounting, storage allocation methods, free-space management. Disk – structure, scheduling, management.',
    topics: [
      ...list('Storage management', 'Storage management – File system, files and directories, structure and implementation of file systems, mounting and unmounting, storage allocation methods, free-space management.',
        ['File system', 'files and directories', 'structure and implementation of file systems', 'mounting and unmounting', 'storage allocation methods', 'free-space management']),
      ...list('Disk', 'Disk – structure, scheduling, management.', ['structure', 'scheduling', 'management']),
    ],
  },
  {
    label: 'Unit V', title: '',
    src: 'I/O management – I/O hardware, I/O interface, kernel I/O subsystem. Protection and security – Access matrix, security threats. Case studies of latest operating systems.',
    topics: [
      ...list('I/O management', 'I/O management – I/O hardware, I/O interface, kernel I/O subsystem.', ['I/O hardware', 'I/O interface', 'kernel I/O subsystem']),
      ...list('Protection and security', 'Protection and security – Access matrix, security threats.', ['Access matrix', 'security threats']),
      { t: 'Case studies of latest operating systems', src: 'Case studies of latest operating systems.' },
    ],
  },
])

/* --------------------------------------------------------------------------- CN */

const CN_RAW = `Unit 1
Introductory Concepts: Introduction to Computer Networks, Goals and Applications of networks, OSI Reference Model: A Layered Approach, Introduction to TCP/IP Protocol Suite.
Connecting Devices: Hubs, Repeaters, Bridges, Two-Layer Switches, Routers, Three-Layer Switches, Gateway.
Physical Layer: The Physical Layer, Network structure and architecture, services, networks topology. Transmission Media - Guided and Unguided, Switching- Circuit Switching, Packet Switching- Virtual Circuits and Datagram Approach, Message Switching. [8 hrs]
Unit 2
The Data Link Layer: Data Link Layer Design Issues, Framing, Error Detection and Correction Techniques e.g Parity, CRC, Checksum, Hamming Code etc., Flow Control Protocols, Stop-and- wait Flow Control, Sliding – Window Flow Control, Error Control, Stop-and-wait ARQ, Go-back-N, Selective-repeat, Data Link Protocols-HDLC.
Medium Access Sub Layer: Channel allocations, ALOHA Protocols (Pure and Slotted), Carrier Sense Multiple Access Protocols (persistent and non-persistent etc.), CSMA with Collision Detection, CSMA/CA, Collision free protocols, IEEE Standards- Ethernet, Token Bus and Token Ring. [10 hrs]
Unit 3
Network Layer: Routing algorithms (Link state, Distant Vector etc.), IP addressing (Classful and Classless), subnetting, IPv4 frame format and functions, IPv6, Congestion Control Algorithms, Packet discarding, Choke packets, Congestion prevention policies, Traffic shaping, Leaky bucket algorithm, Token bucket algorithm, Quality Control. [8 hrs]
Unit 4
Transport Layer: Design Issue, Connection management, User Datagram Protocol, TCP Services, TCP Features, TCP window management, TCP frame format and functions. [6 hrs]
Unit 5
Application Layer: Application Layer Protocols, DNS, Electronic Mail, WWW, FTP, Telnet.
Network Security: Introduction to network security, Message Confidentiality, Message Integrity, Message Authentication, Message Nonrepudiation, Digital signature, and Entity Authentication. [6 hrs]`

const CN_U1A = 'Introductory Concepts: Introduction to Computer Networks, Goals and Applications of networks, OSI Reference Model: A Layered Approach, Introduction to TCP/IP Protocol Suite.'
const CN_U1B = 'Connecting Devices: Hubs, Repeaters, Bridges, Two-Layer Switches, Routers, Three-Layer Switches, Gateway.'
const CN_U1C = 'Physical Layer: The Physical Layer, Network structure and architecture, services, networks topology.'
const CN_U1D = 'Transmission Media - Guided and Unguided, Switching- Circuit Switching, Packet Switching- Virtual Circuits and Datagram Approach, Message Switching.'
const CN_U2A = 'The Data Link Layer: Data Link Layer Design Issues, Framing, Error Detection and Correction Techniques e.g Parity, CRC, Checksum, Hamming Code etc., Flow Control Protocols, Stop-and- wait Flow Control, Sliding – Window Flow Control, Error Control, Stop-and-wait ARQ, Go-back-N, Selective-repeat, Data Link Protocols-HDLC.'
const CN_U2B = 'Medium Access Sub Layer: Channel allocations, ALOHA Protocols (Pure and Slotted), Carrier Sense Multiple Access Protocols (persistent and non-persistent etc.), CSMA with Collision Detection, CSMA/CA, Collision free protocols, IEEE Standards- Ethernet, Token Bus and Token Ring.'
const CN_U3 = 'Network Layer: Routing algorithms (Link state, Distant Vector etc.), IP addressing (Classful and Classless), subnetting, IPv4 frame format and functions, IPv6, Congestion Control Algorithms, Packet discarding, Choke packets, Congestion prevention policies, Traffic shaping, Leaky bucket algorithm, Token bucket algorithm, Quality Control.'
const CN_U4 = 'Transport Layer: Design Issue, Connection management, User Datagram Protocol, TCP Services, TCP Features, TCP window management, TCP frame format and functions.'
const CN_U5A = 'Application Layer: Application Layer Protocols, DNS, Electronic Mail, WWW, FTP, Telnet.'
const CN_U5B = 'Network Security: Introduction to network security, Message Confidentiality, Message Integrity, Message Authentication, Message Nonrepudiation, Digital signature, and Entity Authentication.'

const CN_UNITS = build('cn-img', [
  {
    label: 'Unit 1', title: '', hours: '8 hrs', src: [CN_U1A, CN_U1B, CN_U1C, CN_U1D].join(' '),
    topics: [
      ...list('Introductory Concepts', CN_U1A, ['Introduction to Computer Networks', 'Goals and Applications of networks', 'OSI Reference Model: A Layered Approach', 'Introduction to TCP/IP Protocol Suite']),
      ...list('Connecting Devices', CN_U1B, ['Hubs', 'Repeaters', 'Bridges', 'Two-Layer Switches', 'Routers', 'Three-Layer Switches', 'Gateway']),
      ...list('Physical Layer', CN_U1C, ['The Physical Layer', 'Network structure and architecture', 'services', 'networks topology']),
      { t: 'Transmission Media - Guided and Unguided', g: 'Physical Layer', src: CN_U1D },
      { t: 'Switching', g: 'Physical Layer', subs: ['Circuit Switching', 'Packet Switching- Virtual Circuits and Datagram Approach', 'Message Switching'], src: CN_U1D },
    ],
  },
  {
    label: 'Unit 2', title: '', hours: '10 hrs', src: [CN_U2A, CN_U2B].join(' '),
    topics: [
      ...list('The Data Link Layer', CN_U2A, ['Data Link Layer Design Issues', 'Framing']),
      { t: 'Error Detection and Correction Techniques', g: 'The Data Link Layer', subs: ['Parity', 'CRC', 'Checksum', 'Hamming Code'], src: CN_U2A,
        flags: ['The syllabus gives the subtopics as examples: “e.g Parity, CRC, Checksum, Hamming Code etc.”'] },
      ...list('The Data Link Layer', CN_U2A, ['Flow Control Protocols', 'Stop-and- wait Flow Control', 'Sliding – Window Flow Control', 'Error Control', 'Stop-and-wait ARQ', 'Go-back-N', 'Selective-repeat', 'Data Link Protocols-HDLC']),
      ...list('Medium Access Sub Layer', CN_U2B, ['Channel allocations', 'ALOHA Protocols (Pure and Slotted)', 'Carrier Sense Multiple Access Protocols (persistent and non-persistent etc.)', 'CSMA with Collision Detection', 'CSMA/CA', 'Collision free protocols']),
      { t: 'IEEE Standards', g: 'Medium Access Sub Layer', subs: ['Ethernet', 'Token Bus and Token Ring'], src: CN_U2B },
    ],
  },
  {
    label: 'Unit 3', title: '', hours: '8 hrs', src: CN_U3,
    topics: list('Network Layer', CN_U3, ['Routing algorithms (Link state, Distant Vector etc.)', 'IP addressing (Classful and Classless)', 'subnetting', 'IPv4 frame format and functions', 'IPv6', 'Congestion Control Algorithms', 'Packet discarding', 'Choke packets', 'Congestion prevention policies', 'Traffic shaping', 'Leaky bucket algorithm', 'Token bucket algorithm', 'Quality Control']),
  },
  {
    label: 'Unit 4', title: '', hours: '6 hrs', src: CN_U4,
    topics: list('Transport Layer', CN_U4, ['Design Issue', 'Connection management', 'User Datagram Protocol', 'TCP Services', 'TCP Features', 'TCP window management', 'TCP frame format and functions']),
  },
  {
    label: 'Unit 5', title: '', hours: '6 hrs', src: [CN_U5A, CN_U5B].join(' '),
    topics: [
      ...list('Application Layer', CN_U5A, ['Application Layer Protocols', 'DNS', 'Electronic Mail', 'WWW', 'FTP', 'Telnet']),
      ...list('Network Security', CN_U5B, ['Introduction to network security', 'Message Confidentiality', 'Message Integrity', 'Message Authentication', 'Message Nonrepudiation', 'Digital signature', 'Entity Authentication']),
    ],
  },
])

/* -------------------------------------------------------------------------- DAA */

const DAA_RAW = `Unit 1
Introduction: Fundamentals of the Analysis of Algorithms. Performance Analysis-Space complexity, Time complexity, Efficiency –Asymptotic Notations and their properties. Mathematical analysis for Recursive and Non-recursive algorithms.
Unit 2
Brute Force and Divide & Conquer: Brute Force – Computing, Exhaustive Search. Divide and Conquer Methodology – Binary Search – Merge sort – Quick sort. Multiplication of Large Integers and Matrix Multiplication.
Unit 3
Greedy Technique and Dynamic Programming: Greedy Technique –Fractional Knapsack problem, Optimal Merge pattern – Huffman Trees, Prim’s algorithm and Kruskal’s Algorithm, Shortest Path- Dijkstra’s algorithm, Bellman Ford algorithm.
Dynamic programming – Principle of optimality. All pair shortest paths- Floyd’s algorithm, Matrix chain multiplication, 0/1 knapsack problem and Optimal Binary Search Trees.
Unit 4
Backtracking and Branch & Bound: Backtracking – n-Queen problem, Hamiltonian Circuit Problem, Subset Sum Problem, Graph colouring problem.
Branch and Bound – LIFO Search and FIFO search – Knapsack Problem – Travelling Salesman Problem.
Unit 5
NP-Hard and NP-Complete problems: Basic concepts, Non deterministic algorithms, NP – Hard and NP Complete classes, Cook’s theorem.`

const DAA_U1 = 'Introduction: Fundamentals of the Analysis of Algorithms. Performance Analysis-Space complexity, Time complexity, Efficiency –Asymptotic Notations and their properties. Mathematical analysis for Recursive and Non-recursive algorithms.'
const DAA_U2 = 'Brute Force and Divide & Conquer: Brute Force – Computing, Exhaustive Search. Divide and Conquer Methodology – Binary Search – Merge sort – Quick sort. Multiplication of Large Integers and Matrix Multiplication.'
const DAA_U3A = 'Greedy Technique and Dynamic Programming: Greedy Technique –Fractional Knapsack problem, Optimal Merge pattern – Huffman Trees, Prim’s algorithm and Kruskal’s Algorithm, Shortest Path- Dijkstra’s algorithm, Bellman Ford algorithm.'
const DAA_U3B = 'Dynamic programming – Principle of optimality. All pair shortest paths- Floyd’s algorithm, Matrix chain multiplication, 0/1 knapsack problem and Optimal Binary Search Trees.'
const DAA_U4A = 'Backtracking and Branch & Bound: Backtracking – n-Queen problem, Hamiltonian Circuit Problem, Subset Sum Problem, Graph colouring problem.'
const DAA_U4B = 'Branch and Bound – LIFO Search and FIFO search – Knapsack Problem – Travelling Salesman Problem.'
const DAA_U5 = 'NP-Hard and NP-Complete problems: Basic concepts, Non deterministic algorithms, NP – Hard and NP Complete classes, Cook’s theorem.'

const DAA_UNITS = build('daa-img', [
  {
    label: 'Unit 1', title: 'Introduction', src: DAA_U1,
    topics: [
      { t: 'Fundamentals of the Analysis of Algorithms', src: 'Fundamentals of the Analysis of Algorithms.' },
      ...list('Performance Analysis', 'Performance Analysis-Space complexity, Time complexity, Efficiency –Asymptotic Notations and their properties.', ['Space complexity', 'Time complexity']),
      { t: 'Efficiency', g: 'Performance Analysis', subs: ['Asymptotic Notations and their properties'], src: 'Performance Analysis-Space complexity, Time complexity, Efficiency –Asymptotic Notations and their properties.' },
      { t: 'Mathematical analysis for Recursive and Non-recursive algorithms', src: 'Mathematical analysis for Recursive and Non-recursive algorithms.' },
    ],
  },
  {
    label: 'Unit 2', title: 'Brute Force and Divide & Conquer', src: DAA_U2,
    topics: [
      { t: 'Computing', g: 'Brute Force', src: 'Brute Force – Computing, Exhaustive Search.',
        flags: ['Read as an item under “Brute Force” (“Brute Force – Computing, Exhaustive Search”). Check it against your syllabus.'] },
      { t: 'Exhaustive Search', g: 'Brute Force', src: 'Brute Force – Computing, Exhaustive Search.' },
      ...list('Divide and Conquer Methodology', 'Divide and Conquer Methodology – Binary Search – Merge sort – Quick sort.', ['Binary Search', 'Merge sort', 'Quick sort']),
      { t: 'Multiplication of Large Integers and Matrix Multiplication', src: 'Multiplication of Large Integers and Matrix Multiplication.' },
    ],
  },
  {
    label: 'Unit 3', title: 'Greedy Technique and Dynamic Programming', src: [DAA_U3A, DAA_U3B].join(' '),
    topics: [
      { t: 'Fractional Knapsack problem', g: 'Greedy Technique', src: DAA_U3A },
      { t: 'Optimal Merge pattern', g: 'Greedy Technique', subs: ['Huffman Trees'], src: DAA_U3A },
      { t: 'Prim’s algorithm and Kruskal’s Algorithm', g: 'Greedy Technique', src: DAA_U3A },
      { t: 'Shortest Path', g: 'Greedy Technique', subs: ['Dijkstra’s algorithm', 'Bellman Ford algorithm'], src: DAA_U3A },
      { t: 'Principle of optimality', g: 'Dynamic programming', src: DAA_U3B },
      { t: 'All pair shortest paths', g: 'Dynamic programming', subs: ['Floyd’s algorithm'], src: DAA_U3B },
      ...list('Dynamic programming', DAA_U3B, ['Matrix chain multiplication', '0/1 knapsack problem', 'Optimal Binary Search Trees']),
    ],
  },
  {
    label: 'Unit 4', title: 'Backtracking and Branch & Bound', src: [DAA_U4A, DAA_U4B].join(' '),
    topics: [
      ...list('Backtracking', DAA_U4A, ['n-Queen problem', 'Hamiltonian Circuit Problem', 'Subset Sum Problem', 'Graph colouring problem']),
      ...list('Branch and Bound', DAA_U4B, ['LIFO Search and FIFO search', 'Knapsack Problem', 'Travelling Salesman Problem']),
    ],
  },
  {
    label: 'Unit 5', title: 'NP-Hard and NP-Complete problems', src: DAA_U5,
    topics: list(undefined, DAA_U5, ['Basic concepts', 'Non deterministic algorithms', 'NP – Hard and NP Complete classes', 'Cook’s theorem']),
  },
])

/* -------------------------------------------------------------------------- ADC */

const ADC_RAW = `Unit 1: Introduction

1.1 Introduction to communication system
1.2 Communication channels
1.3 Review of signals
1.4 Time scaling and shifting of signals
1.5 Fourier transform and its properties
1.6 Bandpass representation of signals
1.7 Need for modulation

Unit 2: Analog Modulation

2.1 Definition – time domain and frequency domain description (AM, DSBSC)
2.2 Single-tone modulation, power relations in AM waves
2.3 Generation and demodulation of AM waves
2.4 Generation and demodulation of DSBSC waves
2.5 Noise analysis of AM and DSB receivers
2.6 SSB modulation and demodulation
2.7 Introduction to FM and PM
2.8 Frequency Modulation – single-tone FM, spectrum analysis of sinusoidal FM wave
2.9 Narrowband FM and wideband FM
2.10 Generation and demodulation of FM waves
2.11 Noise in FM receiver

Unit 3: Pulse Modulation Techniques

3.1 Sampling
3.2 TDM
3.3 Pulse Code Modulation (PCM)
3.4 Differential PCM systems (DPCM)
3.5 Delta modulation
3.6 Adaptive Delta modulation
3.7 Comparison of PCM and DM systems
3.8 Noise in PCM and DM systems

Unit 4: Baseband Modulation

4.1 Model of digital communication systems
4.2 Gram-Schmidt orthogonalization
4.3 Geometric interpretation of signals
4.4 Detection of known signals in noise
4.5 Probability of error
4.6 Matched filter receiver and correlation receiver
4.7 Requirements of a line encoding format
4.8 Line encoding formats – Unipolar, Polar, Bipolar, Manchester encoding
4.9 Digital Subscriber Line

Unit 5: Digital Modulation Techniques

5.1 Digital modulation formats
5.2 Coherent binary modulation techniques (BPSK, BFSK)
5.3 Coherent quadrature modulation techniques (QPSK)
5.4 Non-coherent binary modulation techniques (DPSK)
5.5 BER for BPSK
5.6 Huffman and Shannon-Fano encoding`

function numberedUnits(raw: string): USpec[] {
  const units: USpec[] = []
  for (const line of raw.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const u = /^(Unit \d+): (.+)$/.exec(line)
    if (u) {
      units.push({ label: u[1], title: u[2], src: line, topics: [] })
      continue
    }
    const t = /^(\d+\.\d+) (.+)$/.exec(line)
    if (t && units.length) units[units.length - 1].topics.push({ n: t[1], t: t[2], src: line })
  }
  return units
}

const ADC_UNITS = build('adc-chat', numberedUnits(ADC_RAW))

/* ------------------------------------------------------------------- documents */

/* --------------------------------------------------------------------------- SE */

const SE_RAW = `Unit 1 Introduction
1.1 Introduction, need and software characteristics: introduction to software engineering, need of Software Engineering, software characteristics
1.2 Software development life-cycle models: Build and Fix, Waterfall model, V-model, Prototyping model, Incremental model, Iterative enhancement Model, RAD model, Spiral model
1.3 Introduction to Agile, the Agile Manifesto and the 12 Principles: introduction to Agile, Agile manifesto, 12 Principles behind Agile manifesto
1.4 Agile methodologies: Lean, Kanban, Extreme Programming and Scrum: Lean, Kanban, Extreme programming, Scrum (framework, roles and responsibilities, product backlog, sprint backlog, scrum events, user stories)
1.5 Comparison of traditional models vs Agile methodology, and DevOps: comparison of traditional models vs Agile methodology, introduction to DevOps
Unit 2 Requirement Engineering
2.1 Requirements engineering, elicitation, specification and validation: Requirements Elicitation Techniques, requirements specification, Functional and non-Functional requirements, Software Requirement Specification (SRS), requirements validation
2.2 Requirements analysis and models: Requirements analysis, Models for Requirements analysis
2.3 ER diagrams, Data Flow Diagrams (DFD) and Data Dictionary: ER diagrams, data flow diagram, Data Dictionary
Unit 3 System Design and Project Management
3.1 Design principles, modularity and design approaches: problem partitioning, modularity, design approaches (level-oriented, data flow oriented, object-oriented)
3.2 Cohesion, coupling and their classification: Cohesion & Coupling, Classification of Cohesiveness & Coupling
3.3 Structured analysis and extending DFD to structure chart: structured analysis, extending DFD to structure chart, traditional component notation
3.4 Software project planning and project scheduling (CPM, PERT): Project planning and Project scheduling (CPM, PERT)
3.5 Software size metrics and cost estimation models: Size Metrics (LOC, Token Count, Function Count), Cost estimation (Function Point Analysis, COCOMO I, Putnam Estimation Model)
Unit 4 Software Testing
4.1 Software testing process, V&V and testing levels: Software Testing process and Terminologies, Verification and Validation, Unit, Integration, System, Acceptance, Regression testing
4.2 White-box, Black-box, Mutation testing and Testing Tools & Standards: White box testing, Black box testing, Mutation testing, Testing Tools and Standards
Unit 5 Reliability, Quality Assurance and Maintenance
5.1 Software reliability, quality models, standards and SQA: Reliability issues, metrics and models, Software quality, metrics and models (McCall’s, Boehm’s), ISO 9000, ISO 9001, SEI CMM, Six Sigma
5.2 Software risk analysis and risk management: Software Risk Analysis and Risk Management
5.3 Software reuse, configuration management and maintenance: Types of software maintenance, Maintenance Models, Reverse Engineering, Software Re-engineering, Software Re-structuring, Re-use, Configuration Management`

const SE_UNITS = build('se-plan', [
  {
    label: 'Unit 1', title: 'Introduction',
    src: 'Unit 1 Introduction\n1.1 Introduction, need and software characteristics: introduction to software engineering, need of Software Engineering, software characteristics\n1.2 Software development life-cycle models: Build and Fix, Waterfall model, V-model, Prototyping model, Incremental model, Iterative enhancement Model, RAD model, Spiral model\n1.3 Introduction to Agile, the Agile Manifesto and the 12 Principles: introduction to Agile, Agile manifesto, 12 Principles behind Agile manifesto\n1.4 Agile methodologies: Lean, Kanban, Extreme Programming and Scrum: Lean, Kanban, Extreme programming, Scrum (framework, roles and responsibilities, product backlog, sprint backlog, scrum events, user stories)\n1.5 Comparison of traditional models vs Agile methodology, and DevOps: comparison of traditional models vs Agile methodology, introduction to DevOps',
    topics: [
      { n: '1.1', t: 'Introduction, need and software characteristics', subs: ['introduction to software engineering', 'need of Software Engineering', 'software characteristics'], src: '1.1 Introduction, need and software characteristics: introduction to software engineering, need of Software Engineering, software characteristics' },
      { n: '1.2', t: 'Software development life-cycle models', subs: ['Build and Fix', 'Waterfall model', 'V-model', 'Prototyping model', 'Incremental model', 'Iterative enhancement Model', 'RAD model', 'Spiral model'], src: '1.2 Software development life-cycle models: Build and Fix, Waterfall model, V-model, Prototyping model, Incremental model, Iterative enhancement Model, RAD model, Spiral model' },
      { n: '1.3', t: 'Introduction to Agile, the Agile Manifesto and the 12 Principles', subs: ['introduction to Agile', 'Agile manifesto', '12 Principles behind Agile manifesto'], src: '1.3 Introduction to Agile, the Agile Manifesto and the 12 Principles: introduction to Agile, Agile manifesto, 12 Principles behind Agile manifesto' },
      { n: '1.4', t: 'Agile methodologies: Lean, Kanban, Extreme Programming and Scrum', subs: ['Lean', 'Kanban', 'Extreme programming', 'Scrum (framework, roles and responsibilities, product backlog, sprint backlog, scrum events, user stories)'], src: '1.4 Agile methodologies: Lean, Kanban, Extreme Programming and Scrum: Lean, Kanban, Extreme programming, Scrum (framework, roles and responsibilities, product backlog, sprint backlog, scrum events, user stories)' },
      { n: '1.5', t: 'Comparison of traditional models vs Agile methodology, and DevOps', subs: ['comparison of traditional models vs Agile methodology', 'introduction to DevOps'], src: '1.5 Comparison of traditional models vs Agile methodology, and DevOps: comparison of traditional models vs Agile methodology, introduction to DevOps' },
    ],
  },
  {
    label: 'Unit 2', title: 'Requirement Engineering',
    src: 'Unit 2 Requirement Engineering\n2.1 Requirements engineering, elicitation, specification and validation: Requirements Elicitation Techniques, requirements specification, Functional and non-Functional requirements, Software Requirement Specification (SRS), requirements validation\n2.2 Requirements analysis and models: Requirements analysis, Models for Requirements analysis\n2.3 ER diagrams, Data Flow Diagrams (DFD) and Data Dictionary: ER diagrams, data flow diagram, Data Dictionary',
    topics: [
      { n: '2.1', t: 'Requirements engineering, elicitation, specification and validation', subs: ['Requirements Elicitation Techniques', 'requirements specification', 'Functional and non-Functional requirements', 'Software Requirement Specification (SRS)', 'requirements validation'], src: '2.1 Requirements engineering, elicitation, specification and validation: Requirements Elicitation Techniques, requirements specification, Functional and non-Functional requirements, Software Requirement Specification (SRS), requirements validation' },
      { n: '2.2', t: 'Requirements analysis and models', subs: ['Requirements analysis', 'Models for Requirements analysis'], src: '2.2 Requirements analysis and models: Requirements analysis, Models for Requirements analysis' },
      { n: '2.3', t: 'ER diagrams, Data Flow Diagrams (DFD) and Data Dictionary', subs: ['ER diagrams', 'data flow diagram', 'Data Dictionary'], src: '2.3 ER diagrams, Data Flow Diagrams (DFD) and Data Dictionary: ER diagrams, data flow diagram, Data Dictionary' },
    ],
  },
  {
    label: 'Unit 3', title: 'System Design and Project Management',
    src: 'Unit 3 System Design and Project Management\n3.1 Design principles, modularity and design approaches: problem partitioning, modularity, design approaches (level-oriented, data flow oriented, object-oriented)\n3.2 Cohesion, coupling and their classification: Cohesion & Coupling, Classification of Cohesiveness & Coupling\n3.3 Structured analysis and extending DFD to structure chart: structured analysis, extending DFD to structure chart, traditional component notation\n3.4 Software project planning and project scheduling (CPM, PERT): Project planning and Project scheduling (CPM, PERT)\n3.5 Software size metrics and cost estimation models: Size Metrics (LOC, Token Count, Function Count), Cost estimation (Function Point Analysis, COCOMO I, Putnam Estimation Model)',
    topics: [
      { n: '3.1', t: 'Design principles, modularity and design approaches', subs: ['problem partitioning', 'modularity', 'design approaches (level-oriented, data flow oriented, object-oriented)'], src: '3.1 Design principles, modularity and design approaches: problem partitioning, modularity, design approaches (level-oriented, data flow oriented, object-oriented)' },
      { n: '3.2', t: 'Cohesion, coupling and their classification', subs: ['Cohesion & Coupling', 'Classification of Cohesiveness & Coupling'], src: '3.2 Cohesion, coupling and their classification: Cohesion & Coupling, Classification of Cohesiveness & Coupling' },
      { n: '3.3', t: 'Structured analysis and extending DFD to structure chart', subs: ['structured analysis', 'extending DFD to structure chart', 'traditional component notation'], src: '3.3 Structured analysis and extending DFD to structure chart: structured analysis, extending DFD to structure chart, traditional component notation' },
      { n: '3.4', t: 'Software project planning and project scheduling (CPM, PERT)', subs: ['Project planning and Project scheduling (CPM, PERT)'], src: '3.4 Software project planning and project scheduling (CPM, PERT): Project planning and Project scheduling (CPM, PERT)' },
      { n: '3.5', t: 'Software size metrics and cost estimation models', subs: ['Size Metrics (LOC, Token Count, Function Count)', 'Cost estimation (Function Point Analysis, COCOMO I, Putnam Estimation Model)'], src: '3.5 Software size metrics and cost estimation models: Size Metrics (LOC, Token Count, Function Count), Cost estimation (Function Point Analysis, COCOMO I, Putnam Estimation Model)' },
    ],
  },
  {
    label: 'Unit 4', title: 'Software Testing',
    src: 'Unit 4 Software Testing\n4.1 Software testing process, V&V and testing levels: Software Testing process and Terminologies, Verification and Validation, Unit, Integration, System, Acceptance, Regression testing\n4.2 White-box, Black-box, Mutation testing and Testing Tools & Standards: White box testing, Black box testing, Mutation testing, Testing Tools and Standards',
    topics: [
      { n: '4.1', t: 'Software testing process, V&V and testing levels', subs: ['Software Testing process and Terminologies', 'Verification and Validation', 'Unit', 'Integration', 'System', 'Acceptance', 'Regression testing'], src: '4.1 Software testing process, V&V and testing levels: Software Testing process and Terminologies, Verification and Validation, Unit, Integration, System, Acceptance, Regression testing' },
      { n: '4.2', t: 'White-box, Black-box, Mutation testing and Testing Tools & Standards', subs: ['White box testing', 'Black box testing', 'Mutation testing', 'Testing Tools and Standards'], src: '4.2 White-box, Black-box, Mutation testing and Testing Tools & Standards: White box testing, Black box testing, Mutation testing, Testing Tools and Standards' },
    ],
  },
  {
    label: 'Unit 5', title: 'Reliability, Quality Assurance and Maintenance',
    src: 'Unit 5 Reliability, Quality Assurance and Maintenance\n5.1 Software reliability, quality models, standards and SQA: Reliability issues, metrics and models, Software quality, metrics and models (McCall’s, Boehm’s), ISO 9000, ISO 9001, SEI CMM, Six Sigma\n5.2 Software risk analysis and risk management: Software Risk Analysis and Risk Management\n5.3 Software reuse, configuration management and maintenance: Types of software maintenance, Maintenance Models, Reverse Engineering, Software Re-engineering, Software Re-structuring, Re-use, Configuration Management',
    topics: [
      { n: '5.1', t: 'Software reliability, quality models, standards and SQA', subs: ['Reliability issues', 'metrics and models', 'Software quality', 'metrics and models (McCall’s, Boehm’s)', 'ISO 9000', 'ISO 9001', 'SEI CMM', 'Six Sigma'], src: '5.1 Software reliability, quality models, standards and SQA: Reliability issues, metrics and models, Software quality, metrics and models (McCall’s, Boehm’s), ISO 9000, ISO 9001, SEI CMM, Six Sigma' },
      { n: '5.2', t: 'Software risk analysis and risk management', subs: ['Software Risk Analysis and Risk Management'], src: '5.2 Software risk analysis and risk management: Software Risk Analysis and Risk Management' },
      { n: '5.3', t: 'Software reuse, configuration management and maintenance', subs: ['Types of software maintenance', 'Maintenance Models', 'Reverse Engineering', 'Software Re-engineering', 'Software Re-structuring', 'Re-use', 'Configuration Management'], src: '5.3 Software reuse, configuration management and maintenance: Types of software maintenance, Maintenance Models, Reverse Engineering, Software Re-engineering, Software Re-structuring, Re-use, Configuration Management' },
    ],
  },
])

export const RECEIVED_SYLLABI: (ReceivedSyllabus & { readings: string[] })[] = [
  {
    id: 'se-plan',
    subjectId: 'se',
    label: 'SE syllabus, as your SE plan sets it out',
    fileName: 'SE_1_Books_1_Syllabus_Plan.pdf',
    receivedOn: '2026-12-19',
    format: 'pdf',
    rawText: SE_RAW,
    method: 'Taken from the unit and topic headings of your Software Engineering plan, which follows your syllabus. Each heading is a topic with its number; the terms listed after its colon are its subtopics. If your syllabus sheet words something differently, edit it here.',
    units: SE_UNITS,
    readings: ['Roger S. Pressman, Software Engineering: A Practitioner’s Approach, 7th ed.'],
  },
  {
    id: 'daa-img',
    subjectId: 'daa',
    label: 'DAA syllabus',
    receivedOn: '2026-12-09',
    format: 'image',
    rawText: DAA_RAW,
    method: PARAGRAPH_METHOD + ' The heading at the start of each unit became the unit title.',
    units: DAA_UNITS,
    readings: [
      'T.H. Cormen, C. E. Leiserson, R. L. Rivest “Introduction to Algorithms”, The MIT Press, 4th Edition, 2022',
      'Ellis Horowitz, Sartaj Sahni, Sanguthevar Rajasekaran, “Computer Algorithms”, Silicon Press, 2nd Edition, 2007.',
      'Michael T. Goodrich and Roberto Tamassia, “Design and Analysis of Algorithms”, Wiley, Edition 2021.',
      'Jon Kleinberg And Eva Tardos, “Algorithm Design”, Pearson, 1st Edition, 2005.',
    ],
  },
  {
    id: 'os-pdf',
    subjectId: 'os',
    label: 'OS syllabus PDF, Course Contents',
    fileName: 'OS_syllabus-2_dated_6_Aug_2024.pdf',
    receivedOn: '2026-12-08',
    format: 'pdf',
    meta: { code: 'COCSC301/ CACSC301/ CDCSC301' },
    rawText: OS_RAW,
    method: PARAGRAPH_METHOD + ' The theory lecture plan and lab plan in the same PDF were not imported.',
    units: OS_UNITS,
    readings: [
      'Silberschatz, A., Galvin, P. B., and Gagne, G. 2009. “Operating System” Principles (8th ed.)”, Wiley.',
      'Stallings, W. 2014. “Operating Systems: Internals and Design Principles” (8th ed.)”, Pearson.',
      'Tanenbaum, A. S. 2007. “Modern Operating Systems” (3rd ed.)”, Pearson.',
    ],
  },
  {
    id: 'adc-chat',
    subjectId: 'adc',
    label: 'ADC syllabus',
    receivedOn: '2026-12-10',
    format: 'text',
    rawText: ADC_RAW,
    method: 'The syllabus is already numbered, so each “Unit n: Title” line became a unit and each numbered line (1.1, 1.2, …) became a topic with its number, word for word. Nothing was added or left out.',
    units: ADC_UNITS,
    readings: [],
  },
  {
    id: 'cn-img',
    subjectId: 'cn',
    label: 'CN syllabus, course INITC12',
    receivedOn: '2026-12-09',
    format: 'image',
    meta: { code: 'INITC12' },
    rawText: CN_RAW,
    method: PARAGRAPH_METHOD + ' The hours printed at the end of each unit are kept with the unit.',
    units: CN_UNITS,
    readings: [
      'Forouzan, “Data Communication and Networking”, TMH, 4th Edition.',
      'A.S. Tanenbaum, “Computer Networks”, PHI, 4th Edition.',
      'W. Stallings, “Data and Computer Communication”, Macmillan Press.',
      'Comer, “Computer Networks and Internet”, PHI.',
      'Comer, “Internetworking with TCP/IP”, PHI.',
      'W. Stallings, “Data and Computer Communication”, McMillan.',
      'J. Martin, “Computer Network and Distributed Data Processing”, PHI.',
      'W. Stallings, “Local Networks”, McMillan.',
      'M. Schwartz, “Computer Communication Network Design and Analysis”, PHI.',
      'S. Keshav, “An Engineering Approach to Computer Networking, Pearson”',
    ],
  },
]

export function receivedFor(subjectId: SubjectId) {
  return RECEIVED_SYLLABI.filter((d) => d.subjectId === subjectId)
}

export function receivedById(id: string | undefined) {
  return RECEIVED_SYLLABI.find((d) => d.id === id)
}
