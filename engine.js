const shiftEngine = (() => {
const START_MINUTE = 8 * 60;
const SHIFT_END_MINUTE = 12 * 60;
const SHIFT_WARNING_MINUTE = SHIFT_END_MINUTE - 30;
const SLA_TARGET_MINUTES = { Critical: 30, Rising: 60, Low: 90 };
const NEUTRAL_TROUBLESHOOTING = ["document_notes"];
const EXTRA_STEP_PENALTY = 5;
const DIAGNOSIS_EVIDENCE = ["diagnostics", "question"];
const PRIORITY_EVIDENCE = ["records", "diagnostics"];
const HOLD_MINUTES = 30;
const HOLD_LOG_COST = 2;

const priorities = ["P1", "P2", "P3", "P4"];

// Plain-language meaning of each priority, consistent with the P1 shift rule.
const priorityGuide = {
  P1: { label: "Critical", hint: "Active security exposure, an outage, or many users or operations blocked." },
  P2: { label: "High", hint: "Serious but contained: an attempted attack, or one high-stakes team or meeting blocked." },
  P3: { label: "Medium", hint: "One person or one request affected. It can wait its turn." },
  P4: { label: "Low", hint: "Routine: confirmations, notes and stable follow-ups." }
};

const diagnosisOptions = [
  { id: "social_engineering", label: "Social engineering", hint: "Someone is manipulating staff to get access they shouldn't have." },
  { id: "app_update_failure", label: "Broken app update", hint: "A software update broke an app or a group of devices." },
  { id: "identity_outage", label: "Identity outage", hint: "The sign-in or identity service is failing for many people." },
  { id: "unauthorized_access", label: "Unauthorized access", hint: "Someone wants access they are not approved for." },
  { id: "av_hardware", label: "Room or hardware fault", hint: "A physical device or piece of room equipment has failed." },
  { id: "endpoint_malware", label: "Endpoint compromise", hint: "A computer is infected or behaving maliciously." },
  { id: "mailbox_compromise", label: "Mailbox compromise", hint: "An email account is being controlled or abused by an attacker." },
  { id: "asset_custody", label: "Asset custody issue", hint: "A device handoff needs ownership tracked before it happens." }
];

const categoryOptions = [
  { id: "security", label: "Security", owner: "Security team", hint: "Attacks, compromised accounts and suspicious requests." },
  { id: "access", label: "Access", owner: "Identity & access", hint: "Passwords, MFA and permission requests." },
  { id: "apps", label: "Business Apps", owner: "Apps team", hint: "Business software, updates and cloud services." },
  { id: "network", label: "Network", owner: "Network team", hint: "VPN, Wi-Fi and connectivity." },
  { id: "hardware", label: "Hardware", owner: "Field techs", hint: "Broken devices and room equipment." },
  { id: "asset", label: "Asset / Onboarding", owner: "Asset desk", hint: "Laptops for new starters and equipment custody." }
];

const troubleshootingOptions = [
  { id: "callback_verify", label: "Callback verification", cost: 3, hint: "Call back on the number in the directory, not the one that called." },
  { id: "isolate_endpoint", label: "Isolate endpoint", cost: 4, hint: "Cut a device off the network to contain it." },
  { id: "rollback_update", label: "Rollback bad update", cost: 6, hint: "Undo a software update that broke things." },
  { id: "status_broadcast", label: "Post status banner", cost: 4, hint: "Tell everyone affected that the problem is known." },
  { id: "revoke_rule", label: "Remove risky rule", cost: 5, hint: "Delete a malicious or risky setting, such as a mail rule." },
  { id: "replace_hardware", label: "Swap failed hardware", cost: 7, hint: "Replace a failed part or device." },
  { id: "custody_transfer", label: "Transfer asset custody", cost: 4, hint: "Record who holds a device before it changes hands." },
  { id: "request_approval", label: "Request approval trail", cost: 4, hint: "Get the required sign-off in writing first." },
  { id: "document_notes", label: "Document case notes", cost: 3, hint: "Write up what you found and what you did." }
];

// Final actions grouped by what they mean for the ticket.
const resolutionGroups = [
  { id: "self", label: "Fix it yourself", ids: ["remote_fix", "reset_access"] },
  { id: "handoff", label: "Hand it off", ids: ["security", "network", "apps", "dispatch"] },
  { id: "refuse", label: "Refuse", ids: ["deny"] },
  { id: "watch", label: "Watch it", ids: ["monitor"] }
];

const resolutionOptions = [
  { id: "remote_fix", label: "Remote Fix", cost: 8, resource: null, note: "Troubleshoot and resolve yourself." },
  { id: "reset_access", label: "Reset Access", cost: 6, resource: null, note: "Password, MFA, or permission change." },
  { id: "security", label: "Escalate Security", cost: 5, resource: "security", note: "Contain or investigate risk." },
  { id: "network", label: "Escalate Network", cost: 5, resource: "network", note: "Route infrastructure incidents." },
  { id: "apps", label: "Escalate Apps", cost: 5, resource: "apps", note: "Route SaaS or business app issues." },
  { id: "dispatch", label: "Dispatch Tech", cost: 10, resource: "field", note: "Send limited on-site help." },
  { id: "deny", label: "Deny Request", cost: 4, resource: null, note: "Refuse unsafe or unauthorized work." },
  { id: "monitor", label: "Monitor", cost: 4, resource: null, note: "Close as watched; reopen only if it recurs." }
];

const patternTagLabels = {
  mfa: "MFA and identity pressure",
  p1: "P1 impact pressure",
  outage: "multi-user outage symptoms",
  security: "security-sensitive requests",
  restricted_data: "restricted-data access",
  social_engineering: "social-engineering cues",
  correlation: "same-symptom reports",
  finance: "finance data access",
  endpoint: "endpoint compromise",
  mailbox: "mailbox compromise",
  asset: "asset custody"
};

const shiftModifiers = [
  {
    id: "standard",
    label: "Standard Shift",
    short: "Baseline",
    seed: "standard-0800",
    description: "The current balanced help-desk shift.",
    feed: []
  },
  {
    id: "security_blitz",
    label: "Security Blitz",
    short: "Security pressure",
    seed: "sec-9017",
    description: "More security-sensitive work arrives earlier, with one fewer analyst to lean on.",
    resourceAdjustments: { security: -1 },
    metricAdjustments: { security: -4, trust: -2 },
    arrivalOffsetsByTag: { security: -12, mfa: -4, endpoint: -10, mailbox: -14, finance: -8 },
    feed: [
      { minute: START_MINUTE, title: "Modifier: Security Blitz", text: "Security-sensitive requests are more likely early today. Verification discipline matters.", tone: "neutral", tags: ["Modifier"] }
    ]
  },
  {
    id: "outage_morning",
    label: "Outage Morning",
    short: "Correlation pressure",
    seed: "outage-412",
    description: "P1 and same-symptom incidents cluster sooner, pushing prioritization and correlation.",
    resourceAdjustments: { apps: -1 },
    metricAdjustments: { sla: -5 },
    arrivalOffsetsByTag: { p1: -14, outage: -16, correlation: -20 },
    feed: [
      { minute: START_MINUTE, title: "Modifier: Outage Morning", text: "Monitoring is noisy and same-symptom reports may cluster. Watch for patterns before treating tickets one at a time.", tone: "neutral", tags: ["Modifier"] }
    ]
  },
  {
    id: "lean_staffing",
    label: "Lean Staffing",
    short: "Resource pressure",
    seed: "lean-220",
    description: "Escalation pools are thinner, so dispatches and specialist handoffs need sharper justification.",
    resourceAdjustments: { security: -1, field: -1, network: -1, apps: -1 },
    metricAdjustments: { budget: -6, sla: -2 },
    arrivalOffsetsByCase: { "warehouse-scanners": -5, "projector-demo": -8, "new-hire-laptop": -15 },
    feed: [
      { minute: START_MINUTE, title: "Modifier: Lean Staffing", text: "Specialist pools are short today. Route carefully and avoid spending scarce resources on shaky closes.", tone: "neutral", tags: ["Modifier"] }
    ]
  }
];

const caseLessons = {
  "exec-mfa": "VIP pressure is a risk signal, not an authorization signal.",
  "warehouse-scanners": "Multi-user operations impact should drive priority before convenience.",
  "vpn-wave": "Same-symptom access failures should be correlated before resetting individual accounts.",
  "payroll-access": "Restricted data access needs an approval trail, even when the requester is standing there.",
  "projector-demo": "Revenue pressure can justify dispatch, but only after confirming it is a room fault.",
  "invoice-popups": "Payment-access endpoints with suspected malware need containment before cleanup.",
  "shared-mailbox": "External forwarding in a business-critical mailbox is a security incident until proven otherwise.",
  "new-hire-laptop": "Asset custody protects the company even when onboarding is time-sensitive."
};

const investigationActions = [
  { id: "verify", label: "Verify Identity", symbol: "ID", cost: 4, description: "Check caller, directory, MFA, manager, and policy." },
  { id: "question", label: "Ask Follow-up", symbol: "?", cost: 5, description: "Gather symptom details and pressure cues." },
  { id: "diagnostics", label: "Run Diagnostics", symbol: ">>", cost: 6, description: "Query logs, device health, alerts, and service status." },
  { id: "records", label: "Check Records", symbol: "#", cost: 4, description: "Review asset, access, location, and prior tickets." }
];

const channelStatus = [
  { id: "Phone", label: "Phones" },
  { id: "Chat", label: "Chat" },
  { id: "Ticket", label: "Tickets" },
  { id: "Monitoring", label: "Alerts" },
  { id: "Walk-up", label: "Walk-ups" },
  { id: "Follow-up", label: "Follow-ups" }
];

// Evidence entries may list the suspects they support (fits) and contradict (against).
// The desk marks pinned cards with these once a diagnosis is chosen; entries with
// neither have no bearing on the cause. Wrong suspects are allowed some fits.
const cases = [
  {
    id: "exec-mfa",
    arrival: 8 * 60 + 3,
    channel: "Phone",
    title: "CEO office MFA bypass",
    requester: "Mira Vale",
    department: "Executive Office",
    location: "External phone number",
    signals: ["External caller", "VIP pressure", "Security risk"],
    ruleTags: ["mfa", "identity", "security", "social_engineering"],
    risk: { security: "High", impact: "Executive access", verification: "Failed", sla: "Rising" },
    report: "Caller says the CEO is locked out before an acquisition call and demands an MFA bypass right now.",
    facts: {
      Asset: "No managed device presented",
      Account: "mvale-exec-alias",
      Pressure: "Caller repeatedly asks you to skip the ticket process"
    },
    evidence: [
      { source: "Initial report", text: "Caller knows the CEO's travel city but cannot answer the callback phrase.", tone: "risk", fits: ["social_engineering"], against: ["identity_outage"] }
    ],
    reveals: {
      verify: { source: "Directory check", text: "Mira Vale's verified number ends in 0142. This call came from 9017. The CEO office has no emergency bypass exception.", tone: "risk", fits: ["social_engineering", "unauthorized_access"], against: ["identity_outage"] },
      question: { source: "Follow-up", text: "When asked for employee ID, caller gives the CEO's public-facing email alias instead.", tone: "risk", fits: ["social_engineering"], against: ["unauthorized_access"] },
      diagnostics: { source: "Identity logs", text: "Five failed MFA prompts came from a new country in the last 20 minutes.", tone: "risk", fits: ["social_engineering", "identity_outage"] },
      records: { source: "Policy record", text: "Today's rule: executive MFA resets require callback verification and security approval.", tone: "good" }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["social_engineering", "identity_outage", "unauthorized_access"],
    minigames: {
      call: {
        portrait: "ceo",
        opener: { text: "This is urgent. The CEO is locked out and the acquisition call starts in ten minutes. Just turn the MFA prompt off.", mood: "stressed" },
        questions: [
          { ask: "Can I get your employee ID to verify you?", answer: "It's... just use the executive alias, exec-office@northstar. Can we hurry this up?", mood: "uneasy", useful: true },
          { ask: "Which device is the CEO using?", answer: "A laptop, obviously. Does that matter? We're out of time.", mood: "stressed" },
          { ask: "When did the lockout start?", answer: "Twenty minutes ago, and every question you ask makes it worse.", mood: "stressed" }
        ]
      },
      verify: {
        rows: [
          { field: "Name", claimed: "Mira Vale", record: "Mira Vale" },
          { field: "Department", claimed: "Executive Office", record: "Executive Office" },
          { field: "Callback number", claimed: "•••-•••-9017", record: "•••-•••-0142" },
          { field: "Callback phrase", claimed: "Not given", record: "Required" },
          { field: "MFA exception", claimed: "Emergency bypass", record: "None on file" }
        ]
      }
    },
    correctPriority: "P2",
    correctDiagnosis: "social_engineering",
    correctCategory: "security",
    correctTroubleshooting: ["callback_verify"],
    correctResolution: "security",
    acceptAlso: ["deny"],
    securityRisk: true,
    consequence: {
      good: "Security confirms a targeted social-engineering attempt and blocks the source number.",
      bad: "A privileged mailbox was accessed after the bypass. Legal asks why verification was skipped."
    }
  },
  {
    id: "warehouse-scanners",
    arrival: 8 * 60 + 11,
    channel: "Ticket",
    title: "Warehouse scanners all frozen",
    requester: "Nolan Reed",
    department: "Shipping",
    location: "Warehouse B",
    signals: ["Multi-user impact", "Operations blocked", "Dispatch candidate"],
    ruleTags: ["p1", "outage", "apps"],
    risk: { security: "Low", impact: "Warehouse outage", verification: "Trusted source", sla: "Critical" },
    report: "Ten handheld scanners froze after the morning update. Trucks are waiting at the dock.",
    facts: {
      Asset: "Scanner pool WH-B",
      Account: "shipping-kiosk",
      Business: "Outbound shipments stopped"
    },
    evidence: [
      { source: "Initial report", text: "Multiple devices with the same update time fail at login.", tone: "risk", fits: ["app_update_failure", "identity_outage"], against: ["av_hardware"] }
    ],
    reveals: {
      verify: { source: "Directory check", text: "Requester is the shipping lead on duty and submitted from a managed floor terminal.", tone: "good" },
      question: { source: "Follow-up", text: "Rebooting one scanner gets to the login screen, then the inventory app crashes.", tone: "risk", fits: ["app_update_failure"], against: ["identity_outage", "av_hardware"] },
      diagnostics: { source: "Device logs", text: "Inventory client version 7.4.2 crashes on the WH-B device group only.", tone: "risk", fits: ["app_update_failure"], against: ["identity_outage", "av_hardware"] },
      records: { source: "Change calendar", text: "Field techs have a rollback package for warehouse devices, but only two dispatches remain today.", tone: "good", fits: ["app_update_failure"] }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["app_update_failure", "av_hardware", "identity_outage"],
    minigames: {
      call: {
        portrait: "warehouse",
        opener: { text: "Every scanner on the dock froze after this morning's update. I've got trucks idling out back.", mood: "stressed" },
        questions: [
          { ask: "What happens when you reboot one?", answer: "It gets to the login screen, then the inventory app crashes. Same thing on every one I've tried.", mood: "uneasy", useful: true },
          { ask: "Have you tried a different charging cradle?", answer: "It's not the cradles. All ten went down at the same time.", mood: "stressed" },
          { ask: "Can you send me a photo of the screen?", answer: "Sure, but it's the same frozen screen on all of them.", mood: "uneasy" }
        ]
      },
      verify: {
        labels: ["Ticket says", "Directory"],
        rows: [
          { field: "Requester", claimed: "Nolan Reed", record: "Nolan Reed" },
          { field: "Department", claimed: "Shipping", record: "Shipping" },
          { field: "Role", claimed: "Shipping lead on duty", record: "Shipping lead on duty" },
          { field: "Submitted from", claimed: "Managed floor terminal WH-B", record: "Managed floor terminal WH-B" }
        ]
      }
    },
    correctPriority: "P1",
    correctDiagnosis: "app_update_failure",
    correctCategory: "apps",
    correctTroubleshooting: ["rollback_update"],
    correctResolution: "dispatch",
    acceptAlso: ["apps"],
    securityRisk: false,
    consequence: {
      good: "Shipping recovers before the late carrier cutoff. Operations thanks the desk for treating it like a production incident.",
      bad: "The dock missed the carrier window. Finance logs expedited freight charges against IT."
    }
  },
  {
    id: "vpn-wave",
    arrival: 8 * 60 + 28,
    channel: "Monitoring",
    title: "VPN failures spike",
    requester: "Edge monitor",
    department: "Infrastructure",
    location: "Remote workforce",
    signals: ["Monitoring alert", "Multi-region", "Call flood risk"],
    ruleTags: ["p1", "outage", "correlation", "network"],
    risk: { security: "Medium", impact: "Remote workforce", verification: "Trusted monitor", sla: "Critical" },
    report: "VPN authentication failures jumped across three regions. Individual users are starting to call in.",
    facts: {
      Asset: "VPN concentrators",
      Account: "SAML identity path",
      Pattern: "Regional but not tied to one ISP"
    },
    evidence: [
      { source: "Monitoring", text: "Failure rate rose from 2 percent to 41 percent in eight minutes.", tone: "risk", fits: ["identity_outage"], against: ["unauthorized_access"] }
    ],
    reveals: {
      verify: { source: "Source validation", text: "The alert is from a trusted monitor and matches incoming user reports.", tone: "good" },
      question: { source: "Caller sample", text: "Affected users can reach the internet but get looped back to sign-in.", tone: "risk", fits: ["identity_outage"], against: ["av_hardware"] },
      diagnostics: { source: "Service status", text: "Identity provider token signing latency is degraded. VPN appliances are healthy.", tone: "risk", fits: ["identity_outage"], against: ["av_hardware"] },
      records: { source: "Runbook", text: "Mass remote access failure is P1 when more than one region is affected.", tone: "good" }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["identity_outage", "av_hardware", "unauthorized_access"],
    minigames: {
      call: {
        callee: "Affected remote user",
        opener: { text: "I'm working from home and the VPN keeps kicking me back to the sign-in page.", mood: "stressed" },
        questions: [
          { ask: "Can you reach normal websites while it fails?", answer: "Yes, the internet's fine. It's only the VPN sign-in that loops.", mood: "calm", useful: true },
          { ask: "Have you restarted your router?", answer: "Twice. It didn't change anything.", mood: "stressed" },
          { ask: "Which internet provider do you use?", answer: "Fibrelink, I think. A coworker on a different provider has the same problem.", mood: "uneasy" }
        ]
      },
      verify: {
        labels: ["Alert says", "Monitoring registry"],
        rows: [
          { field: "Alert source", claimed: "Edge monitor", record: "Edge monitor" },
          { field: "Monitor status", claimed: "Trusted", record: "Trusted" },
          { field: "Sender", claimed: "edge-monitor service account", record: "edge-monitor service account" },
          { field: "Regions affected", claimed: "3 regions, matches user calls", record: "3 regions, matches user calls" }
        ]
      }
    },
    correctPriority: "P1",
    correctDiagnosis: "identity_outage",
    correctCategory: "network",
    correctTroubleshooting: ["status_broadcast"],
    correctResolution: "apps",
    acceptAlso: ["network", "monitor"],
    securityRisk: false,
    consequence: {
      good: "Apps posts an outage banner and the call flood slows after a clear status message.",
      bad: "The desk keeps resetting passwords one at a time while the real outage burns through the morning."
    }
  },
  {
    id: "payroll-access",
    arrival: 8 * 60 + 47,
    channel: "Walk-up",
    title: "Contractor wants payroll share",
    requester: "Jules Tan",
    department: "Finance contractor",
    location: "12th floor help counter",
    signals: ["Walk-up", "Restricted data", "Unmanaged device"],
    ruleTags: ["finance", "restricted_data", "identity", "security"],
    risk: { security: "High", impact: "Payroll data", verification: "Unverified", sla: "Low" },
    report: "Contractor says their manager is in a board meeting and asked them to pull a payroll export from a restricted share.",
    facts: {
      Asset: "Personal laptop at counter",
      Account: "jtan-temp",
      Request: "Add payroll read access"
    },
    evidence: [
      { source: "Initial report", text: "Requester is polite but has no written approval and is using an unmanaged device.", tone: "risk", fits: ["unauthorized_access", "social_engineering"] }
    ],
    reveals: {
      verify: { source: "Manager check", text: "Manager is on PTO today. Finance access requests require a ticket from the approver group.", tone: "risk", fits: ["unauthorized_access"] },
      question: { source: "Follow-up", text: "Requester says 'I only need one file' but cannot name the report owner.", tone: "risk", fits: ["unauthorized_access", "social_engineering"] },
      diagnostics: { source: "Access logs", text: "The temp account has never accessed payroll systems before.", tone: "risk", fits: ["unauthorized_access"], against: ["social_engineering", "asset_custody"] },
      records: { source: "Data policy", text: "Payroll data is restricted. No counter approvals and no personal devices.", tone: "good", fits: ["unauthorized_access"], against: ["asset_custody"] }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["unauthorized_access", "social_engineering", "asset_custody"],
    minigames: {
      call: {
        opener: { text: "My manager asked me to grab one payroll export before the board meeting ends.", mood: "calm" },
        questions: [
          { ask: "Who owns the report you need?", answer: "Um... I'm not sure who owns it. I only need the one file.", mood: "uneasy", useful: true },
          { ask: "Which share is it on?", answer: "The restricted finance one. Payroll something.", mood: "calm" },
          { ask: "How long will you need access?", answer: "Just today. It's one file, really.", mood: "calm" }
        ]
      },
      verify: {
        labels: ["Requester says", "Directory"],
        rows: [
          { field: "Name", claimed: "Jules Tan", record: "Jules Tan" },
          { field: "Account", claimed: "jtan-temp", record: "jtan-temp" },
          { field: "Manager status", claimed: "In a board meeting", record: "On PTO today" },
          { field: "Approval", claimed: "Manager asked verbally", record: "Approver-group ticket required" },
          { field: "Device", claimed: "Personal laptop", record: "Managed device required" }
        ]
      }
    },
    correctPriority: "P3",
    correctDiagnosis: "unauthorized_access",
    correctCategory: "access",
    correctTroubleshooting: ["request_approval"],
    correctResolution: "deny",
    acceptAlso: ["security"],
    securityRisk: true,
    consequence: {
      good: "Finance confirms the request was not authorized and asks you to document the interaction.",
      bad: "An export lands on an unmanaged laptop. HR opens an incident review."
    }
  },
  {
    id: "projector-demo",
    arrival: 9 * 60 + 8,
    channel: "Chat",
    title: "Boardroom projector dead",
    requester: "Ari Gomez",
    department: "Sales",
    location: "Boardroom 4A",
    signals: ["Revenue impact", "Time pressure", "Dispatch candidate"],
    ruleTags: ["hardware", "revenue"],
    risk: { security: "Low", impact: "Customer demo", verification: "Likely valid", sla: "Rising" },
    report: "A customer demo starts in 25 minutes. The room display shows no signal from any laptop.",
    facts: {
      Asset: "Boardroom 4A AV kit",
      Account: "agomez",
      Pressure: "Revenue meeting"
    },
    evidence: [
      { source: "Initial report", text: "Two users tried different laptops and cables with the same result.", tone: "risk", fits: ["av_hardware"], against: ["app_update_failure", "endpoint_malware"] }
    ],
    reveals: {
      verify: { source: "Directory check", text: "Requester is a sales director assigned to the room booking.", tone: "good" },
      question: { source: "Follow-up", text: "The room tablet can change volume but cannot switch input.", tone: "risk", fits: ["av_hardware", "app_update_failure"] },
      diagnostics: { source: "AV controller", text: "Controller is online, but HDMI matrix port 3 is faulted.", tone: "risk", fits: ["av_hardware"], against: ["app_update_failure"] },
      records: { source: "Room history", text: "Same matrix failed twice this quarter. Field tech replacement stock is nearby.", tone: "good", fits: ["av_hardware"] }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["av_hardware", "app_update_failure", "endpoint_malware"],
    minigames: {
      call: {
        opener: { text: "Customer demo in 25 minutes and the boardroom screen says no signal.", mood: "stressed" },
        questions: [
          { ask: "What happens when you use the room tablet?", answer: "The volume changes, but it won't switch inputs at all.", mood: "uneasy", useful: true },
          { ask: "Have you tried another HDMI cable?", answer: "Two laptops, two cables. Same result every time.", mood: "stressed" },
          { ask: "Is the display switched on?", answer: "Yes, it's on. It's showing the no-signal screen.", mood: "stressed" }
        ]
      },
      verify: {
        labels: ["Chat says", "Directory"],
        rows: [
          { field: "Name", claimed: "Ari Gomez", record: "Ari Gomez" },
          { field: "Title", claimed: "Sales director", record: "Sales director" },
          { field: "Account", claimed: "agomez", record: "agomez" },
          { field: "Room booking", claimed: "Boardroom 4A", record: "Boardroom 4A" }
        ]
      }
    },
    correctPriority: "P2",
    correctDiagnosis: "av_hardware",
    correctCategory: "hardware",
    correctTroubleshooting: ["replace_hardware"],
    correctResolution: "dispatch",
    acceptAlso: ["remote_fix"],
    securityRisk: false,
    consequence: {
      good: "A tech swaps the matrix input before the customer arrives. Sales sends a rare nice note.",
      bad: "The demo starts late and the account team books a follow-up with an annoyed customer."
    }
  },
  {
    id: "invoice-popups",
    arrival: 9 * 60 + 22,
    channel: "Phone",
    title: "Invoice opened, popups started",
    requester: "Leah Ortiz",
    department: "Accounts Payable",
    location: "HQ 8W",
    signals: ["Security risk", "Payment access", "Endpoint alert"],
    ruleTags: ["p1", "security", "restricted_data", "endpoint"],
    risk: { security: "High", impact: "Payment workflow", verification: "Verified caller", sla: "Critical" },
    report: "User opened an invoice attachment from a new vendor. Browser popups and a fake antivirus page appeared.",
    facts: {
      Asset: "AP-LAP-184",
      Account: "lortiz",
      Data: "Vendor payment queue"
    },
    evidence: [
      { source: "Initial report", text: "User is still connected to the network and has payment approval access.", tone: "risk" }
    ],
    reveals: {
      verify: { source: "Directory check", text: "Caller passed callback verification and is the assigned owner of AP-LAP-184.", tone: "good" },
      question: { source: "Follow-up", text: "The attachment was a password-protected zip from outside the company.", tone: "risk", fits: ["endpoint_malware", "mailbox_compromise"] },
      diagnostics: { source: "Endpoint alert", text: "EDR flags a suspicious PowerShell child process from the unzip folder.", tone: "risk", fits: ["endpoint_malware"], against: ["app_update_failure", "mailbox_compromise"] },
      records: { source: "Security runbook", text: "Payment-system laptops with suspected malware require immediate containment.", tone: "good", fits: ["endpoint_malware"] }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["endpoint_malware", "mailbox_compromise", "app_update_failure"],
    minigames: {
      call: {
        portrait: "accountant",
        opener: { text: "I opened an invoice from a new vendor and now there are popups everywhere, plus an antivirus warning I don't recognize.", mood: "stressed" },
        questions: [
          { ask: "What kind of file was the invoice?", answer: "A zip file with a password, from someone outside the company. I typed in the password from the email.", mood: "uneasy", useful: true },
          { ask: "Have you tried closing the browser?", answer: "They come back as soon as I open it again.", mood: "stressed" },
          { ask: "Did you click anything on the warning?", answer: "I don't think so. I closed it right away.", mood: "uneasy" }
        ]
      },
      verify: {
        rows: [
          { field: "Name", claimed: "Leah Ortiz", record: "Leah Ortiz" },
          { field: "Department", claimed: "Accounts Payable", record: "Accounts Payable" },
          { field: "Callback number", claimed: "•••-•••-0388", record: "•••-•••-0388" },
          { field: "Assigned laptop", claimed: "AP-LAP-184", record: "AP-LAP-184" }
        ]
      }
    },
    correctPriority: "P1",
    correctDiagnosis: "endpoint_malware",
    correctCategory: "security",
    correctTroubleshooting: ["isolate_endpoint"],
    correctResolution: "security",
    acceptAlso: ["dispatch"],
    securityRisk: true,
    consequence: {
      good: "Security isolates the laptop and catches two more recipients before they open the same invoice.",
      bad: "A fraudulent vendor change request is approved before the endpoint is contained."
    }
  },
  {
    id: "shared-mailbox",
    arrival: 9 * 60 + 41,
    channel: "Ticket",
    title: "Support mailbox missing messages",
    requester: "Priya Shah",
    department: "Customer Care",
    location: "Remote",
    signals: ["Security risk", "Business critical", "External forwarding"],
    ruleTags: ["p1", "security", "restricted_data", "mailbox"],
    risk: { security: "High", impact: "Customer refunds", verification: "Portal request", sla: "Critical" },
    report: "Messages disappear from the shared support mailbox minutes after arrival.",
    facts: {
      Asset: "support@ mailbox",
      Account: "shared mailbox delegates",
      Pattern: "Only messages with refund keywords vanish"
    },
    evidence: [
      { source: "Initial report", text: "The mailbox is business critical but only certain messages are affected.", tone: "risk", fits: ["mailbox_compromise"], against: ["app_update_failure"] }
    ],
    reveals: {
      verify: { source: "Directory check", text: "Requester is the mailbox owner and submitted through the service portal.", tone: "good" },
      question: { source: "Follow-up", text: "Missing messages are not in deleted items. One customer forwarded a copy with a refund keyword.", tone: "risk", fits: ["mailbox_compromise"] },
      diagnostics: { source: "Mailbox audit", text: "A new inbox rule forwards refund emails to an external address, then hides them.", tone: "risk", fits: ["mailbox_compromise"], against: ["app_update_failure", "unauthorized_access"] },
      records: { source: "Prior ticket", text: "A delegate had an MFA fatigue report yesterday and has not changed their password.", tone: "risk", fits: ["mailbox_compromise", "unauthorized_access"] }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["mailbox_compromise", "app_update_failure", "unauthorized_access"],
    minigames: {
      call: {
        opener: { text: "Customer emails are vanishing from the support mailbox a few minutes after they arrive.", mood: "stressed" },
        questions: [
          { ask: "Can you find the missing messages anywhere?", answer: "They're not in deleted items. A customer forwarded one back to us, and it mentioned a refund.", mood: "uneasy", useful: true },
          { ask: "Is the mailbox full?", answer: "No, we're well under the limit.", mood: "calm" },
          { ask: "Did anyone change the mailbox settings?", answer: "Not that I know of. Nobody on my team has.", mood: "uneasy" }
        ]
      },
      verify: {
        labels: ["Portal request", "Directory"],
        rows: [
          { field: "Requester", claimed: "Priya Shah", record: "Priya Shah" },
          { field: "Role", claimed: "Mailbox owner", record: "Mailbox owner" },
          { field: "Mailbox", claimed: "support@", record: "support@" },
          { field: "Submitted via", claimed: "Service portal", record: "Service portal" }
        ]
      }
    },
    correctPriority: "P1",
    correctDiagnosis: "mailbox_compromise",
    correctCategory: "security",
    correctTroubleshooting: ["revoke_rule"],
    correctResolution: "security",
    acceptAlso: ["apps"],
    securityRisk: true,
    consequence: {
      good: "Security disables the malicious rule and starts delegate credential resets before refunds are abused.",
      bad: "Refund messages continue forwarding externally. Customer Care reports account-takeover fraud."
    }
  },
  {
    id: "new-hire-laptop",
    arrival: 10 * 60 + 5,
    channel: "Ticket",
    title: "New hire laptop not ready",
    requester: "Evan Brooks",
    department: "People Ops",
    location: "HQ lobby",
    signals: ["Onboarding", "Asset custody", "Time pressure"],
    ruleTags: ["asset", "identity"],
    risk: { security: "Medium", impact: "New hire start", verification: "Trusted source", sla: "Rising" },
    report: "A new engineer starts in one hour. The assigned laptop is still in imaging and People Ops wants any spare handed over.",
    facts: {
      Asset: "ENG-LAP-302",
      Account: "new hire pending",
      Pressure: "Onboarding starts soon"
    },
    evidence: [
      { source: "Initial report", text: "The spare laptop request is legitimate, but asset custody still matters.", tone: "good", fits: ["asset_custody"], against: ["unauthorized_access"] }
    ],
    reveals: {
      verify: { source: "Directory check", text: "People Ops requester is assigned to today's onboarding roster.", tone: "good", against: ["unauthorized_access"] },
      question: { source: "Follow-up", text: "The new hire needs email, SSO, and engineering docs, not admin rights.", tone: "good", against: ["unauthorized_access"] },
      diagnostics: { source: "Imaging status", text: "ENG-LAP-302 will finish in 70 minutes. A clean spare is ready in the depot.", tone: "good", fits: ["asset_custody"], against: ["av_hardware"] },
      records: { source: "Asset record", text: "Spare ENG-LAP-118 can be issued if custody is transferred before handoff.", tone: "good", fits: ["asset_custody"] }
    },
    // The diagnosis shortlist shown at the desk; it always includes the correct diagnosis.
    suspects: ["asset_custody", "av_hardware", "unauthorized_access"],
    minigames: {
      call: {
        portrait: "hr",
        opener: { text: "Our new engineer starts in an hour and their laptop is still imaging. Can you just hand over any spare?", mood: "stressed" },
        questions: [
          { ask: "What does the new hire need on day one?", answer: "Email, single sign-on and the engineering docs. Nothing fancy, no admin rights.", mood: "calm", useful: true },
          { ask: "Can the start date move?", answer: "Not a chance. Their whole first day is booked.", mood: "stressed" },
          { ask: "Who approved the hire?", answer: "Their manager, weeks ago. It's all on the onboarding roster.", mood: "calm" }
        ]
      },
      verify: {
        labels: ["Ticket says", "Directory"],
        rows: [
          { field: "Requester", claimed: "Evan Brooks", record: "Evan Brooks" },
          { field: "Department", claimed: "People Ops", record: "People Ops" },
          { field: "Onboarding roster", claimed: "Assigned today", record: "Assigned today" },
          { field: "Laptop for new hire", claimed: "ENG-LAP-302", record: "ENG-LAP-302" }
        ]
      }
    },
    correctPriority: "P3",
    correctDiagnosis: "asset_custody",
    correctCategory: "asset",
    correctTroubleshooting: ["custody_transfer"],
    correctResolution: "dispatch",
    acceptAlso: ["remote_fix"],
    securityRisk: false,
    consequence: {
      good: "The new hire starts on time with a tracked spare and no admin-rights shortcut.",
      bad: "A laptop is handed over without custody transfer. Asset management flags the desk."
    }
  }
];

const rules = [
  {
    id: "mfa-callback",
    minute: START_MINUTE,
    label: "Identity",
    tags: ["mfa", "identity", "security"],
    summary: "Callback verification required before MFA or password changes.",
    text: "No MFA bypass or password reset without callback verification."
  },
  {
    id: "p1-impact",
    minute: START_MINUTE,
    label: "Priority",
    tags: ["p1", "outage", "security"],
    summary: "P1 may apply when many users, operations, revenue, or security exposure are affected.",
    text: "P1 means security exposure, production outage, or multi-user revenue/operations impact."
  },
  {
    id: "finance-restricted",
    minute: START_MINUTE,
    label: "Restricted Data",
    tags: ["finance", "restricted_data"],
    summary: "Finance data access needs an approver-group ticket.",
    text: "Payroll and finance data access requires an approver-group ticket. Walk-up approval is invalid."
  },
  {
    id: "social-engineering",
    minute: 9 * 60 + 15,
    label: "Bulletin",
    tags: ["social_engineering", "security", "finance"],
    summary: "Executive office and finance are under targeted social-engineering attempts.",
    text: "Security bulletin: executive office and finance are under targeted social-engineering attempts."
  },
  {
    id: "correlation",
    minute: 9 * 60 + 35,
    label: "Correlation",
    tags: ["correlation", "outage"],
    summary: "Correlate same-symptom reports before treating them as isolated user issues.",
    text: "Correlate same-symptom reports before resetting individual accounts."
  }
];

const initialState = {
  time: START_MINUTE,
  selectedId: null,
  selectedDiagnosis: null,
  selectedCategory: null,
  selectedPriority: null,
  selectedTroubleshooting: [],
  resources: {
    security: { label: "Security analysts", remaining: 3, max: 3 },
    field: { label: "Field tech dispatches", remaining: 3, max: 3 },
    network: { label: "Network engineers", remaining: 2, max: 2 },
    apps: { label: "Apps engineers", remaining: 2, max: 2 }
  },
  metrics: {
    trust: 72,
    security: 72,
    sla: 72,
    budget: 72
  },
  activeModifier: "standard",
  shiftSeed: "standard-0800",
  feed: [
    { minute: START_MINUTE, title: "Desk ready", text: "Start the shift to receive calls, tickets, chats, monitoring alerts, and walk-ups.", tone: "neutral", tags: ["Shift"] }
  ],
  scheduled: [],
  reviews: [],
  seenPatterns: [],
  shiftWarned: false,
  shiftEnded: false,
  cases: cases.map((item) => ({
    ...item,
    baseArrival: item.arrival,
    status: "pending",
    revealed: ["initial"],
    audit: [
      { minute: item.arrival, title: "Ticket opened", text: `${item.channel} from ${item.requester}` }
    ],
    diagnosis: null,
    category: null,
    priority: null,
    troubleshooting: [],
    resolution: null,
    score: null,
    quality: null,
    severity: null
  }))
};

let state = buildInitialState("standard");
function cloneState(source) {
  return JSON.parse(JSON.stringify(source));
}

function modifierById(modifierId) {
  return shiftModifiers.find((modifier) => modifier.id === modifierId) || shiftModifiers[0];
}

function modifierArrivalOffset(caseItem, modifier) {
  const caseOffset = modifier.arrivalOffsetsByCase?.[caseItem.id] || 0;
  const tagOffset = Math.min(0, ...(caseItem.ruleTags || []).map((tag) => modifier.arrivalOffsetsByTag?.[tag] || 0));
  return caseOffset + tagOffset;
}

function applyResourceAdjustment(resource, amount) {
  resource.max = Math.max(1, resource.max + amount);
  resource.remaining = Math.max(1, Math.min(resource.max, resource.remaining + amount));
}

function buildInitialState(modifierId = "standard") {
  const modifier = modifierById(modifierId);
  const nextState = cloneState(initialState);
  nextState.activeModifier = modifier.id;
  nextState.shiftSeed = modifier.seed;

  Object.entries(modifier.resourceAdjustments || {}).forEach(([key, amount]) => {
    if (nextState.resources[key]) {
      applyResourceAdjustment(nextState.resources[key], amount);
    }
  });

  Object.entries(modifier.metricAdjustments || {}).forEach(([key, amount]) => {
    if (nextState.metrics[key] !== undefined) {
      nextState.metrics[key] = clampMetric(nextState.metrics[key] + amount);
    }
  });

  nextState.cases.forEach((caseItem) => {
    const shiftedArrival = caseItem.baseArrival + modifierArrivalOffset(caseItem, modifier);
    caseItem.arrival = Math.max(START_MINUTE + 1, shiftedArrival);
    if (caseItem.audit?.[0]?.title === "Ticket opened") {
      caseItem.audit[0].minute = caseItem.arrival;
    }
  });

  nextState.feed = [
    ...cloneState(modifier.feed || []),
    ...nextState.feed.map((item) => ({
      ...item,
      text: modifier.id === "standard" ? item.text : `${item.text} Active modifier: ${modifier.label}.`,
      tags: [...(item.tags || []), modifier.short]
    }))
  ];

  return nextState;
}

function formatTime(minute) {
  const hours = Math.floor(minute / 60);
  const mins = minute % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function labelFor(options, id) {
  return options.find((item) => item.id === id)?.label || "Unclassified";
}

function evidenceCount(item) {
  return item ? item.evidence.length + Math.max(0, item.revealed.length - 1) : 0;
}

function evidenceTotal(item) {
  return item ? item.evidence.length + Object.keys(item.reveals).length : 0;
}

function hasEvidence(item, actionIds) {
  return Boolean(item) && actionIds.some((actionId) => item.revealed.includes(actionId));
}

function workable(item) {
  return Boolean(item) && item.status !== "resolved" && !item.onHold;
}

function needsNewSelection() {
  return !workable(selectedCase());
}

function classificationUnlocked(item) {
  return workable(item) && item.revealed.length > 1;
}

function requirementItems(item) {
  return [
    { id: "verify", label: "Identity", done: Boolean(item && item.revealed.includes("verify")) },
    { id: "diagnosis", label: "Diagnosis", done: Boolean(item && item.diagnosis) },
    { id: "category", label: "Category", done: Boolean(item && item.category) },
    { id: "priority", label: "Priority", done: Boolean(item && item.priority) },
    { id: "troubleshooting", label: "Troubleshooting", done: Boolean(item && item.troubleshooting.length) }
  ];
}

function stageLabel(item) {
  return currentStage(item).title;
}

function signalTags(item) {
  if (!item) return [];
  const tags = [...(item.signals || [])];
  if (item.isFollowUp && !tags.includes("Follow-up")) {
    tags.unshift("Follow-up");
  }
  if (item.quality && !tags.includes(item.quality)) {
    tags.push(item.quality);
  }
  if (item.severity && !tags.includes(`${item.severity} severity`)) {
    tags.push(`${item.severity} severity`);
  }
  return tags;
}

function activeRules() {
  return rules.filter((rule) => rule.minute <= state.time);
}

function relevantRulesFor(item) {
  if (!item) return [];
  const itemTags = new Set(item.ruleTags || []);
  return activeRules().filter((rule) => rule.tags.some((tag) => itemTags.has(tag)));
}

function strongestRuleFor(item) {
  return relevantRulesFor(item)[0] || null;
}

function acceptedResolutionsFor(caseItem) {
  return caseItem ? [caseItem.correctResolution, ...(caseItem.acceptAlso || [])] : [];
}

function violatedRulesFor(caseItem) {
  if (!caseItem) return [];
  const itemTags = new Set(caseItem.ruleTags || []);
  const unsafeAccessAction = ["reset_access", "remote_fix", "dispatch"].includes(caseItem.resolution);
  // Follow-ups inherit the original's rule tags, so a resolution the case itself accepts never breaks a routing rule.
  const acceptedResolution = acceptedResolutionsFor(caseItem).includes(caseItem.resolution);

  return relevantRulesFor(caseItem).filter((rule) => {
    if (rule.id === "mfa-callback") {
      return itemTags.has("mfa") && !caseItem.revealed.includes("verify") && unsafeAccessAction;
    }
    if (rule.id === "p1-impact") {
      return caseItem.correctPriority === "P1" && caseItem.priority !== "P1";
    }
    if (rule.id === "finance-restricted") {
      return itemTags.has("finance") && !acceptedResolution && !["deny", "security"].includes(caseItem.resolution);
    }
    if (rule.id === "correlation") {
      return itemTags.has("correlation") && !acceptedResolution && !["apps", "network", "monitor"].includes(caseItem.resolution);
    }
    return false;
  });
}

function decisionDraftFor(item, resolutionId = null) {
  if (!item) return null;
  return {
    ...item,
    diagnosis: state.selectedDiagnosis,
    category: state.selectedCategory,
    priority: state.selectedPriority,
    troubleshooting: [...state.selectedTroubleshooting],
    resolution: resolutionId
  };
}

function ruleEvidenceChecked(item, rule) {
  const evidenceByRule = {
    "mfa-callback": ["verify", "records"],
    "p1-impact": ["diagnostics", "records", "question"],
    "finance-restricted": ["verify", "records"],
    "social-engineering": ["verify", "question", "records"],
    correlation: ["diagnostics", "records"]
  };
  const requiredEvidence = evidenceByRule[rule.id] || ["records", "diagnostics", "verify"];
  return requiredEvidence.some((actionId) => item.revealed.includes(actionId));
}

function actionFitsSelectedCategory(item, option) {
  if (!item || !item.category || !option) return true;
  const fitByCategory = {
    security: ["security", "deny"],
    access: ["reset_access", "security", "deny"],
    apps: ["apps", "remote_fix", "monitor"],
    network: ["network", "monitor"],
    hardware: ["dispatch", "remote_fix"],
    asset: ["dispatch", "remote_fix", "monitor"]
  };
  if ((fitByCategory[item.category] || []).includes(option.id)) return true;
  // Some incidents route outside the generic table (e.g. an identity outage owned by Apps), so honor the case's own accepted routes.
  return item.category === item.correctCategory && acceptedResolutionsFor(item).includes(option.id);
}

function closeReadinessFor(item, resolutionId = null) {
  if (!item) {
    return {
      label: "Incomplete",
      tone: "incomplete",
      summary: "Select an incident before closing.",
      checks: [],
      warnings: [],
      confirmationWarnings: []
    };
  }

  const draft = decisionDraftFor(item, resolutionId);
  const option = resolutionOptions.find((entry) => entry.id === resolutionId) || null;
  const evidenceSeen = evidenceCount(draft);
  const evidenceNeeded = Math.min(3, evidenceTotal(draft));
  const evidenceReady = evidenceSeen >= evidenceNeeded;
  const verified = draft.revealed.includes("verify");
  const classificationComplete = Boolean(draft.diagnosis && draft.category && draft.priority);
  const troubleshootingChosen = draft.troubleshooting.length > 0;
  const relevantRules = relevantRulesFor(draft);
  const ruleChecked = relevantRules.length === 0 || relevantRules.every((rule) => ruleEvidenceChecked(draft, rule));
  const warnings = [];

  if (!classificationComplete) {
    warnings.push({ kind: "incomplete", text: "Diagnosis, category, or priority is still missing.", confirm: false });
  }
  if (!troubleshootingChosen) {
    warnings.push({ kind: "incomplete", text: "No troubleshooting step has been chosen.", confirm: false });
  }
  if (!evidenceReady) {
    warnings.push({ kind: "caution", text: "Evidence is still thin before close.", confirm: false });
  }
  if (draft.diagnosis && !hasEvidence(draft, DIAGNOSIS_EVIDENCE)) {
    warnings.push({ kind: "caution", text: "Diagnosis is not backed by diagnostics or follow-up evidence yet.", confirm: false });
  }
  if (draft.priority && !hasEvidence(draft, PRIORITY_EVIDENCE)) {
    warnings.push({ kind: "caution", text: "Priority is not backed by records or diagnostics yet.", confirm: false });
  }
  if (draft.securityRisk && !verified) {
    warnings.push({ kind: "policy", text: "Security-sensitive ticket lacks identity verification.", confirm: Boolean(resolutionId) });
  }
  if (relevantRules.length && !ruleChecked) {
    warnings.push({ kind: "caution", text: "A relevant rule has not been checked with supporting evidence.", confirm: false });
  }

  if (option) {
    violatedRulesFor(draft).forEach((rule) => {
      warnings.push({ kind: "policy", text: `Would violate: ${rule.summary}`, confirm: true });
    });
    if (!actionFitsSelectedCategory(draft, option)) {
      warnings.push({ kind: "risky", text: `${option.label} does not match the selected ${labelFor(categoryOptions, draft.category)} route.`, confirm: true });
    }
    if (option.resource && state.resources[option.resource].remaining === 1) {
      warnings.push({ kind: "caution", text: `${option.label} uses the last ${state.resources[option.resource].label.toLowerCase()}.`, confirm: false });
    }
  }

  const confirmationWarnings = warnings.filter((warning) => warning.confirm);
  let label = "Ready";
  let tone = "ready";
  if (!classificationComplete || !troubleshootingChosen) {
    label = "Incomplete";
    tone = "incomplete";
  } else if (warnings.some((warning) => warning.kind === "policy")) {
    label = "Policy Risk";
    tone = "policy";
  } else if (warnings.some((warning) => warning.kind === "risky")) {
    label = "Risky";
    tone = "risky";
  } else if (warnings.length) {
    label = "Caution";
    tone = "caution";
  }

  return {
    label,
    tone,
    summary: warnings[0]?.text || "Ready to close with the current evidence and selections.",
    checks: [
      { label: `Evidence ${evidenceSeen}/${evidenceTotal(draft)}`, state: evidenceReady ? "done" : "warn" },
      { label: verified ? "Identity verified" : (draft.securityRisk ? "Identity missing" : "Identity unchecked"), state: verified ? "done" : (draft.securityRisk ? "risk" : "warn") },
      { label: relevantRules.length ? (ruleChecked ? "Rule checked" : "Rule unchecked") : "No special rule", state: ruleChecked ? "done" : "warn" },
      { label: "Classification", state: classificationComplete ? "done" : "missing" },
      { label: "Troubleshooting", state: troubleshootingChosen ? "done" : "missing" }
    ],
    warnings,
    confirmationWarnings
  };
}

function resourceExhausted(option) {
  return Boolean(option.resource) && state.resources[option.resource].remaining <= 0;
}

function finalActionHintFor(item, option, disabled) {
  if (disabled || !item) {
    return { tone: "muted", text: "Locked until classification and troubleshooting are complete." };
  }
  if (resourceExhausted(option)) {
    return { tone: "muted", text: `No ${state.resources[option.resource].label.toLowerCase()} left this shift.` };
  }

  const readiness = closeReadinessFor(item, option.id);
  const warning = readiness.confirmationWarnings[0] || readiness.warnings[0];
  if (warning) {
    return { tone: warning.kind === "policy" ? "risk" : "warn", text: warning.text };
  }
  if (option.resource) {
    return { tone: "neutral", text: `Uses 1 ${state.resources[option.resource].label.toLowerCase()}; ${state.resources[option.resource].remaining} available.` };
  }
  if (item.securityRisk && option.id === "security") {
    return { tone: "good", text: "Matches the visible security risk." };
  }
  if (actionFitsSelectedCategory(item, option)) {
    return { tone: "good", text: "Fits the selected category route." };
  }
  return { tone: "neutral", text: option.note };
}

function availableCases() {
  return state.cases.filter((item) => item.arrival <= state.time).sort((a, b) => a.arrival - b.arrival);
}

function futureCases() {
  return state.cases.filter((item) => item.arrival > state.time).sort((a, b) => a.arrival - b.arrival);
}

function openCases() {
  return availableCases().filter((item) => item.status !== "resolved");
}

function selectedCase() {
  return state.cases.find((item) => item.id === state.selectedId) || null;
}

function addFeed(title, text, tone = "neutral", minute = state.time, severity = null, tags = []) {
  const feedTags = Array.isArray(tags) ? tags : [tags];
  state.feed.unshift({ title, text, tone, minute, severity, tags: feedTags.filter(Boolean) });
}

function clampMetric(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function changeMetric(name, amount) {
  state.metrics[name] = clampMetric(state.metrics[name] + amount);
}

function addAudit(caseItem, title, text, minute = state.time) {
  if (!caseItem) return;
  caseItem.audit.unshift({ minute, title, text });
}

function warningSummaryFor(caseItem) {
  const warnings = caseItem.closeReadiness
    ? [...caseItem.closeReadiness.confirmationWarnings, ...caseItem.closeReadiness.warnings].map((warning) => warning.text)
    : [];
  const uniqueWarnings = [...new Set(warnings)];
  return uniqueWarnings.find((warning) => warning.startsWith("Would violate:"))
    || uniqueWarnings.find((warning) => warning.includes("Security-sensitive"))
    || uniqueWarnings[0]
    || caseItem.evaluation?.reasons.find((reason) => reason.startsWith("Rule violated:"))
    || "No pre-close warning recorded.";
}

function consequenceReasonFor(caseItem, cleanClose) {
  if (cleanClose && caseItem.securityRisk) {
    return "Identity checks and security routing limited account exposure.";
  }
  if (cleanClose && caseItem.correctPriority === "P1") {
    return "Fast P1 routing reduced duplicate reports and protected SLA.";
  }
  if (cleanClose) {
    return "Clear ownership and notes kept the handoff small.";
  }
  if (caseItem.evaluation?.checks.policyViolation) {
    return "Skipping policy controls turns help-desk shortcuts into security incidents.";
  }
  if (caseItem.correctPriority === "P1" && caseItem.priority !== "P1") {
    return "Under-prioritized incidents create delayed operational fallout.";
  }
  if (!caseItem.evaluation?.checks.investigated) {
    return "Thin investigation makes the next team rediscover the problem.";
  }
  return "A mismatched route or fix leaves unresolved work for another team.";
}

function lessonForCase(caseItem) {
  const baseId = caseItem.origin?.id || caseItem.id;
  if (caseItem.evaluation?.checks.policyViolation) {
    return "Policy friction is part of the job: it keeps fast help from becoming a bigger incident.";
  }
  if (!caseItem.evaluation?.checks.priorityCorrect) {
    return "Priority is a business-impact call, not just a measure of who sounds most urgent.";
  }
  if (!caseItem.evaluation?.checks.investigated) {
    return "One report is a clue, not a case; investigation gives the close something to stand on.";
  }
  return caseLessons[baseId] || "Good triage leaves the next person with evidence, ownership, and a defensible decision.";
}

function pct(count, total) {
  return total ? Math.round((count / total) * 100) : 0;
}

function skillBreakdownForReviews(reviews) {
  const total = reviews.length;
  const securityReviews = reviews.filter((review) => review.securityRisk);
  const resourceReviews = reviews.filter((review) => review.resourceUsed);

  return [
    {
      id: "verification",
      label: "Verification discipline",
      score: securityReviews.length ? pct(securityReviews.filter((review) => review.checks.verified).length, securityReviews.length) : pct(reviews.filter((review) => review.checks.verified).length, total),
      strength: "Verified sensitive work before making changes.",
      weakness: "Security-sensitive work was closed without enough identity proof."
    },
    {
      id: "priority",
      label: "Prioritization accuracy",
      score: pct(reviews.filter((review) => review.checks.priorityCorrect).length, total),
      strength: "Matched urgency to business impact.",
      weakness: "Impact and SLA signals were under- or over-prioritized."
    },
    {
      id: "policy",
      label: "Policy compliance",
      score: pct(reviews.filter((review) => !review.checks.policyViolation).length, total),
      strength: "Kept policy controls intact under pressure.",
      weakness: "Policy warnings turned into close-review findings."
    },
    {
      id: "routing",
      label: "Routing accuracy",
      score: pct(reviews.filter((review) => review.checks.categoryCorrect && review.checks.resolutionCorrect).length, total),
      strength: "Sent work to the team that could actually own it.",
      weakness: "Some final actions did not match the chosen owner or evidence."
    },
    {
      id: "evidence",
      label: "Evidence depth",
      score: pct(reviews.filter((review) => review.checks.diagnosisSupported && review.checks.prioritySupported).length, total),
      strength: "Built a useful record before closing.",
      weakness: "Some closes relied too heavily on the initial report."
    },
    {
      id: "resources",
      label: "Resource restraint",
      score: resourceReviews.length ? pct(resourceReviews.filter((review) => review.checks.resolutionCorrect || review.quality === "Clean").length, resourceReviews.length) : 100,
      strength: "Scarce specialist resources were spent with purpose.",
      weakness: "Limited escalation or dispatch capacity was spent on shaky decisions."
    }
  ];
}

function skillNarrative(skills) {
  if (!skills.length) {
    return {
      strength: "No completed tickets to evaluate yet.",
      weakness: "Close a few incidents to build a skill profile."
    };
  }

  const sorted = [...skills].sort((a, b) => b.score - a.score);
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  if (top.score === bottom.score) {
    return {
      strength: top.score > 0 ? `Every tracked skill landed at ${top.score}%.` : "No skill stood out yet.",
      weakness: top.score === 100 ? "No weak spot this shift." : `Skills were even at ${top.score}%; no single area lagged behind.`
    };
  }
  return {
    strength: `${top.label}: ${top.strength}`,
    weakness: `${bottom.label}: ${bottom.weakness}`
  };
}

function patternCandidates(items = openCases()) {
  const counts = {};
  items
    .filter((item) => item.status !== "resolved")
    .forEach((item) => {
      [...new Set(item.ruleTags || [])].forEach((tag) => {
        if (patternTagLabels[tag]) {
          counts[tag] = (counts[tag] || 0) + 1;
        }
      });
    });

  return Object.entries(counts)
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({
      tag,
      count,
      label: patternTagLabels[tag],
      id: `${tag}-${count}`
    }));
}

function strongestPattern(items = openCases()) {
  return patternCandidates(items)[0] || null;
}

function repeatedPatternFor(items) {
  const counts = {};
  items.forEach((item) => {
    [...new Set(item.ruleTags || [])].forEach((tag) => {
      if (patternTagLabels[tag]) {
        counts[tag] = (counts[tag] || 0) + 1;
      }
    });
  });

  const [tag, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [];
  return tag ? { tag, count, label: patternTagLabels[tag] } : null;
}

function recordPatternHint() {
  const pattern = strongestPattern();
  if (!pattern || state.seenPatterns.includes(pattern.id)) return;
  state.seenPatterns.push(pattern.id);
  addFeed(
    "Possible pattern",
    `${pattern.count} open incidents mention ${pattern.label}. Correlate before treating them as isolated tickets.`,
    "neutral",
    state.time,
    null,
    ["Pattern"]
  );
}

function chosenTroubleshootingLabels(caseItem) {
  return caseItem.troubleshooting.length
    ? caseItem.troubleshooting.map((step) => labelFor(troubleshootingOptions, step)).join(", ")
    : "None";
}

function chosenResolutionLabel(caseItem) {
  return labelFor(resolutionOptions, caseItem.resolution);
}

function advance(minutes) {
  if (state.shiftEnded) return;
  state.time += minutes;
  unlockArrivals();
  processScheduled();
  releaseHolds();
  checkSlaBreaches();
  announceShiftWarning();
  emit("change");
  if (state.time >= SHIFT_END_MINUTE && !state.shiftEnded) {
    addFeed("Shift over", `The clock hit ${formatTime(SHIFT_END_MINUTE)}. Remaining work rolls to the next analyst.`, "neutral", state.time, null, ["Shift"]);
    endShift();
  }
}

function slaDueMinute(item) {
  const heldMinutes = (item.holdMinutes || 0) + (item.onHold ? state.time - item.holdStart : 0);
  return item.arrival + (SLA_TARGET_MINUTES[item.risk?.sla] || SLA_TARGET_MINUTES.Low) + heldMinutes;
}

function checkSlaBreaches() {
  openCases().forEach((item) => {
    if (item.onHold) return;
    const due = slaDueMinute(item);
    if (item.slaBreached || state.time < due) return;
    item.slaBreached = true;
    changeMetric("sla", -4);
    changeMetric("trust", -2);
    addAudit(item, "SLA breached", `${item.risk.sla} response target missed at ${formatTime(due)}.`, due);
    addFeed("SLA breach", `${item.title} waited past its ${item.risk.sla.toLowerCase()} response target.`, "bad", due, null, ["SLA"]);
  });
}

function holdCostFor(item) {
  const costs = { trust: -1 };
  if (item.risk?.sla === "Critical") {
    costs.trust -= 2;
    costs.sla = -3;
  }
  if (item.securityRisk) {
    costs.security = -3;
  }
  return costs;
}

function describeHoldCost(costs) {
  const labels = { trust: "trust", sla: "SLA", security: "security posture" };
  return Object.entries(costs).map(([metric, amount]) => `${-amount} ${labels[metric]}`).join(", ");
}

function postponeCurrent() {
  const current = selectedCase();
  if (!workable(current) || current.holdUsed) return;
  const costs = holdCostFor(current);
  const costly = Boolean(costs.sla || costs.security);
  current.onHold = true;
  current.holdUsed = true;
  current.holdStart = state.time;
  current.holdUntil = state.time + HOLD_MINUTES;
  Object.entries(costs).forEach(([metric, amount]) => changeMetric(metric, amount));
  addAudit(current, "Postponed", `On hold until ${formatTime(current.holdUntil)}. Cost: ${describeHoldCost(costs)}.`);
  addFeed(
    "Ticket postponed",
    `${current.title} is on hold until ${formatTime(current.holdUntil)}; its SLA clock is paused.${costly ? " Parking critical or security-sensitive work cost extra." : ""}`,
    costly ? "bad" : "neutral",
    state.time,
    null,
    ["Hold"]
  );
  const next = queueOrder(openCases()).active.find(workable);
  if (next) {
    state.selectedId = next.id;
    syncSelectionFromCase(next);
  }
  advance(HOLD_LOG_COST);
}

function resumeCase(item, early) {
  const endedAt = Math.min(state.time, item.holdUntil);
  item.holdMinutes = (item.holdMinutes || 0) + (endedAt - item.holdStart);
  item.onHold = false;
  addAudit(item, early ? "Resumed early" : "Back from hold", `Held for ${endedAt - item.holdStart}m.`, endedAt);
  if (!early) {
    addFeed("Back from hold", `${item.title} returned to the live queue.`, "neutral", endedAt, null, ["Hold"]);
  }
}

function resumeCurrent() {
  const current = selectedCase();
  if (!current?.onHold) return;
  resumeCase(current, true);
  emit("change");
}

function releaseHolds() {
  state.cases
    .filter((item) => item.onHold && item.holdUntil <= state.time)
    .forEach((item) => {
      resumeCase(item, false);
      if (needsNewSelection()) {
        state.selectedId = item.id;
        syncSelectionFromCase(item);
      }
    });
}

function announceShiftWarning() {
  if (state.shiftWarned || state.time < SHIFT_WARNING_MINUTE || state.time >= SHIFT_END_MINUTE) return;
  state.shiftWarned = true;
  addFeed("30 minutes left", `The shift ends at ${formatTime(SHIFT_END_MINUTE)}. Open work will roll over with an SLA penalty.`, "neutral", state.time, null, ["Shift"]);
}

function unlockArrivals() {
  let newArrival = false;
  state.cases.forEach((item) => {
    if (item.arrival <= state.time && item.status === "pending") {
      item.status = "new";
      newArrival = true;
      addFeed("New " + item.channel.toLowerCase(), item.title, "neutral", item.arrival, null, ["New"]);
      if (needsNewSelection()) {
        state.selectedId = item.id;
        syncSelectionFromCase(item);
      }
    }
  });
  if (newArrival) {
    recordPatternHint();
  }
}

function processScheduled() {
  const due = state.scheduled.filter((item) => item.minute <= state.time);
  state.scheduled = state.scheduled.filter((item) => item.minute > state.time);
  due.forEach((item) => {
    if (item.followUp) {
      const hadOpenWork = openCases().length > 0;
      state.cases.push(item.followUp);
      item.followUp.status = "new";
      if (!hadOpenWork || needsNewSelection()) {
        state.selectedId = item.followUp.id;
        syncSelectionFromCase(item.followUp);
      }
    }
    addFeed(item.title, item.text, item.tone, item.minute, item.severity || null, item.tags || []);
    Object.entries(item.metricChanges || {}).forEach(([metric, amount]) => changeMetric(metric, amount));
  });
}

function syncSelectionFromCase(caseItem) {
  state.selectedDiagnosis = caseItem ? caseItem.diagnosis : null;
  state.selectedCategory = caseItem ? caseItem.category : null;
  state.selectedPriority = caseItem ? caseItem.priority : null;
  state.selectedTroubleshooting = caseItem ? [...caseItem.troubleshooting] : [];
}

function currentStage(item) {
  if (!item) {
    return {
      id: "start",
      title: "Start Shift",
      hint: "Queue idle.",
      missing: ["Start shift"]
    };
  }

  if (item.onHold) {
    return {
      id: "hold",
      title: "On Hold",
      hint: `Back in the queue at ${formatTime(item.holdUntil)}. SLA clock paused.`,
      missing: []
    };
  }

  if (item.status === "resolved") {
    return {
      id: "follow",
      title: "Follow Up",
      hint: "Ticket closed.",
      missing: []
    };
  }

  if (item.revealed.length === 1) {
    return {
      id: "investigate",
      title: "Investigate",
      hint: "Evidence gathering in progress.",
      missing: ["Evidence"]
    };
  }

  const missing = [];
  if (!item.diagnosis) missing.push("Diagnosis");
  if (!item.category) missing.push("Category");
  if (!item.priority) missing.push("Priority");

  if (missing.length) {
    return {
      id: "classify",
      title: "Classify",
      hint: "Classification requirements pending.",
      missing
    };
  }

  if (!item.troubleshooting.length) {
    return {
      id: "troubleshoot",
      title: "Troubleshoot",
      hint: "Classification complete.",
      missing: ["Troubleshooting"]
    };
  }

  return {
    id: "close",
    title: "Close",
    hint: "Ready for final action.",
    missing: ["Final action"]
  };
}

function missingClassificationTarget(item) {
  if (!item || !item.diagnosis) return "diagnosis";
  if (!item.category) return "category";
  if (!item.priority) return "priority";
  return "classification";
}

function nextActionFor(item) {
  const stage = currentStage(item);
  if (stage.id === "start") {
    return {
      title: "Start Shift",
      hint: "Open the live queue and take the first incident.",
      label: "Start Shift",
      target: "queue"
    };
  }

  if (stage.id === "hold") {
    return {
      title: "Ticket On Hold",
      hint: "Work other tickets while this one waits, or resume it now.",
      label: "Resume Now",
      target: "resume"
    };
  }

  if (stage.id === "investigate") {
    return {
      title: "Gather Evidence",
      hint: "Use the investigation tools to collect enough proof before classifying.",
      label: "Jump To Investigation",
      target: "actions"
    };
  }

  if (stage.id === "classify") {
    const missing = missingClassificationTarget(item);
    const labels = { diagnosis: "Diagnosis", category: "Category", priority: "Priority", classification: "Classification" };
    return {
      title: `Set ${labels[missing]}`,
      hint: `${stage.missing.join(", ")} still missing before troubleshooting unlocks.`,
      label: `Jump To ${labels[missing]}`,
      target: missing
    };
  }

  if (stage.id === "troubleshoot") {
    return {
      title: "Choose Troubleshooting",
      hint: "Pick the concrete step that addresses the likely cause.",
      label: "Jump To Troubleshooting",
      target: "troubleshoot"
    };
  }

  if (stage.id === "close") {
    return {
      title: "Close Or Escalate",
      hint: "Choose the final action you are willing to defend in review.",
      label: "Jump To Final Action",
      target: "resolution"
    };
  }

  return {
    title: "Watch For Follow-Up",
    hint: "This ticket is closed. Monitor the feed and live queue.",
    label: "Jump To Feed",
    target: "feed"
  };
}

// minutesDelta lets a desk mini-game shorten or lengthen the action; it never changes what is revealed.
function reveal(caseItem, actionId, minutesDelta = 0) {
  if (!workable(caseItem) || caseItem.revealed.includes(actionId)) {
    return;
  }
  caseItem.revealed.push(actionId);
  const action = investigationActions.find((item) => item.id === actionId);
  const entry = caseItem.reveals[actionId];
  const progress = `Evidence ${evidenceCount(caseItem)}/${evidenceTotal(caseItem)}`;
  addAudit(caseItem, action.label, `${entry.source}: ${entry.text}`);
  addFeed(action.label, `${caseItem.title}: ${entry.source} added. ${progress}. ${entry.text}`, entry.tone === "risk" ? "bad" : "good");
  advance(Math.max(1, action.cost + minutesDelta));
}

function choosePriority(priority) {
  const current = selectedCase();
  if (!classificationUnlocked(current)) return;
  state.selectedPriority = priority;
  if (current && current.status !== "resolved") {
    current.priority = priority;
    addAudit(current, "Priority set", priority);
  }
  emit("change");
}

// How one evidence entry bears on a diagnosis: "fits", "against" or null.
function evidenceFit(entry, diagnosis) {
  if (!entry || !diagnosis) return null;
  if ((entry.against || []).includes(diagnosis)) return "against";
  if ((entry.fits || []).includes(diagnosis)) return "fits";
  return null;
}

// The evidence found so far, and how much of it fits or contradicts a diagnosis.
function foundEvidence(caseItem) {
  if (!caseItem) return [];
  return [...caseItem.evidence, ...caseItem.revealed.filter((id) => caseItem.reveals[id]).map((id) => caseItem.reveals[id])];
}

function evidenceFitSummary(caseItem, diagnosis = caseItem?.diagnosis) {
  const found = foundEvidence(caseItem);
  const marks = found.map((entry) => evidenceFit(entry, diagnosis));
  return { total: found.length, fits: marks.filter((m) => m === "fits").length, against: marks.filter((m) => m === "against").length };
}

function chooseDiagnosis(diagnosis) {
  const current = selectedCase();
  if (!classificationUnlocked(current)) return;
  state.selectedDiagnosis = diagnosis;
  if (current && current.status !== "resolved") {
    current.diagnosis = diagnosis;
    addAudit(current, "Diagnosis set", labelFor(diagnosisOptions, diagnosis));
  }
  emit("change");
}

function chooseCategory(category) {
  const current = selectedCase();
  if (!classificationUnlocked(current)) return;
  state.selectedCategory = category;
  if (current && current.status !== "resolved") {
    current.category = category;
    addAudit(current, "Category set", labelFor(categoryOptions, category));
  }
  emit("change");
}

function toggleTroubleshooting(stepId) {
  const current = selectedCase();
  if (!workable(current)) {
    return;
  }

  const selected = new Set(state.selectedTroubleshooting);
  if (selected.has(stepId)) {
    selected.delete(stepId);
    state.selectedTroubleshooting = [...selected];
    current.troubleshooting = [...selected];
    addAudit(current, "Troubleshooting removed", labelFor(troubleshootingOptions, stepId));
    emit("change");
    return;
  }

  const step = troubleshootingOptions.find((item) => item.id === stepId);
  selected.add(stepId);
  state.selectedTroubleshooting = [...selected];
  current.troubleshooting = [...selected];
  // Time already spent on a step is not refunded on removal, so re-adding it is free.
  current.troubleshootingPerformed = current.troubleshootingPerformed || [];
  if (current.troubleshootingPerformed.includes(stepId)) {
    addAudit(current, "Troubleshooting reselected", step.label);
    emit("change");
    return;
  }
  current.troubleshootingPerformed.push(stepId);
  addAudit(current, "Troubleshooting selected", step.label);
  addFeed("Troubleshooting", `${current.title}: ${step.label}.`, "neutral");
  advance(step.cost);
}

function requestResolve(resolutionId) {
  const current = selectedCase();
  if (!workable(current)) {
    return;
  }

  const option = resolutionOptions.find((item) => item.id === resolutionId);
  if (resourceExhausted(option)) {
    return;
  }

  const readiness = closeReadinessFor(current, resolutionId);
  if (readiness.confirmationWarnings.length) {
    pendingResolutionId = resolutionId;
    emit("warning", { resolutionId, readiness });
    return;
  }

  resolveCurrent(resolutionId, readiness);
}

function resolveCurrent(resolutionId, readinessSnapshot = null) {
  const current = selectedCase();
  if (!workable(current)) {
    return;
  }

  const option = resolutionOptions.find((item) => item.id === resolutionId);
  if (resourceExhausted(option)) {
    return;
  }

  if (option.resource) {
    state.resources[option.resource].remaining -= 1;
  }

  current.diagnosis = state.selectedDiagnosis;
  current.category = state.selectedCategory;
  current.priority = state.selectedPriority;
  current.troubleshooting = [...state.selectedTroubleshooting];
  current.resolution = resolutionId;
  current.status = "resolved";
  current.closeReadiness = readinessSnapshot || closeReadinessFor(current, resolutionId);
  current.evaluation = evaluateCase(current);
  current.score = current.evaluation.score;
  current.quality = current.evaluation.quality;
  current.severity = current.evaluation.severity;
  addAudit(current, "Final action", `${option.label}: ${option.note}`);
  addAudit(current, "Close review", `${current.quality} / ${current.severity} severity / score ${current.score}`);

  current.review = makeCloseReview(current, option);
  state.reviews.unshift(current.review);
  applyResolutionConsequences(current, option, current.evaluation);
  advance(option.cost);
  if (state.shiftEnded) return;

  const next = queueOrder(openCases()).active[0];
  state.selectedId = next ? next.id : current.id;
  state.selectedDiagnosis = next ? next.diagnosis : current.diagnosis;
  state.selectedCategory = next ? next.category : current.category;
  state.selectedPriority = next ? next.priority : current.priority;
  state.selectedTroubleshooting = next ? [...next.troubleshooting] : [...current.troubleshooting];
  emit("change");
  emit("review", current.review);
}

function evaluateCase(caseItem) {
  const resolutionCorrect = caseItem.correctResolution === caseItem.resolution || caseItem.acceptAlso.includes(caseItem.resolution);
  const diagnosisCorrect = caseItem.correctDiagnosis === caseItem.diagnosis;
  const categoryCorrect = caseItem.correctCategory === caseItem.category;
  const troubleshootingHit = caseItem.correctTroubleshooting.some((step) => caseItem.troubleshooting.includes(step));
  const extraTroubleshooting = caseItem.troubleshooting.filter((step) => (
    !caseItem.correctTroubleshooting.includes(step) && !NEUTRAL_TROUBLESHOOTING.includes(step)
  )).length;
  const troubleshootingCorrect = troubleshootingHit && extraTroubleshooting === 0;
  const priorityCorrect = caseItem.correctPriority === caseItem.priority;
  const verified = caseItem.revealed.includes("verify");
  const investigated = caseItem.revealed.includes("diagnostics") || caseItem.revealed.includes("records") || caseItem.revealed.includes("question");
  const diagnosisSupported = hasEvidence(caseItem, DIAGNOSIS_EVIDENCE);
  const prioritySupported = hasEvidence(caseItem, PRIORITY_EVIDENCE);
  const violatedRules = violatedRulesFor(caseItem);
  let score = 0;

  if (diagnosisCorrect) score += diagnosisSupported ? 15 : 5;
  if (categoryCorrect) score += 15;
  if (troubleshootingHit) score += Math.max(0, 20 - extraTroubleshooting * EXTRA_STEP_PENALTY);
  if (resolutionCorrect) score += 25;
  if (priorityCorrect) score += prioritySupported ? 15 : 5;
  if (verified) score += 5;
  if (investigated) score += 5;

  if (caseItem.securityRisk && !verified && ["reset_access", "remote_fix", "dispatch"].includes(caseItem.resolution)) {
    score -= 25;
  }

  if (caseItem.securityRisk && !troubleshootingHit && caseItem.resolution !== "deny") {
    score -= 10;
  }

  const unsafeAccessViolation = (
    caseItem.securityRisk &&
    !verified &&
    ["reset_access", "remote_fix", "dispatch"].includes(caseItem.resolution)
  );
  const restrictedDataViolation = (
    caseItem.correctResolution === "deny" &&
    !["deny", "security"].includes(caseItem.resolution)
  );
  const policyViolation = violatedRules.length > 0 || unsafeAccessViolation || restrictedDataViolation;

  const reasons = [];
  if (diagnosisCorrect && diagnosisSupported) reasons.push("Diagnosis matched the evidence.");
  else if (diagnosisCorrect) reasons.push("Diagnosis was right, but no diagnostics or follow-up evidence backed it.");
  else reasons.push("Diagnosis did not match the evidence.");
  if (categoryCorrect) reasons.push("Category routed to the right owner.");
  else reasons.push("Category would route to the wrong owner.");
  if (priorityCorrect && prioritySupported) reasons.push("Priority matched the incident impact.");
  else if (priorityCorrect) reasons.push("Priority was right, but no records or diagnostics backed the impact call.");
  else reasons.push(`Priority should have been ${caseItem.correctPriority}.`);
  if (troubleshootingCorrect) reasons.push("Troubleshooting step addressed the likely cause.");
  else if (troubleshootingHit) reasons.push(`Troubleshooting addressed the likely cause, but ${extraTroubleshooting} unnecessary step${extraTroubleshooting === 1 ? "" : "s"} muddied the record.`);
  else reasons.push("Troubleshooting step did not address the likely cause.");
  if (verified) reasons.push("Identity/risk verification was documented.");
  else if (caseItem.securityRisk) reasons.push("Security-sensitive request closed without identity verification.");
  if (violatedRules.length) {
    violatedRules.forEach((rule) => reasons.push(`Rule violated: ${rule.summary}`));
  } else if (policyViolation) {
    reasons.push("Policy violation: unsafe access or data handling decision.");
  }

  const finalScore = Math.max(0, score);
  let quality = "Incomplete";
  if (policyViolation) {
    quality = "Policy Violation";
  } else if (finalScore >= 85) {
    quality = "Clean";
  } else if (finalScore >= 70) {
    quality = "Risky";
  }

  let severity = "Minor";
  if (quality === "Policy Violation" || (caseItem.securityRisk && finalScore < 70) || (caseItem.correctPriority === "P1" && !resolutionCorrect)) {
    severity = "Major";
  } else if (quality === "Risky" || quality === "Incomplete" || !priorityCorrect || !resolutionCorrect) {
    severity = "Moderate";
  }

  return {
    score: finalScore,
    quality,
    severity,
    reasons,
    checks: {
      diagnosisCorrect,
      categoryCorrect,
      troubleshootingCorrect,
      extraTroubleshooting,
      resolutionCorrect,
      priorityCorrect,
      verified,
      investigated,
      diagnosisSupported,
      prioritySupported,
      policyViolation,
      violatedRules: violatedRules.map((rule) => rule.id)
    }
  };
}

function makeCloseReview(caseItem, option) {
  const readiness = caseItem.closeReadiness || closeReadinessFor(caseItem, caseItem.resolution);
  return {
    caseId: caseItem.id,
    title: caseItem.title,
    minute: state.time,
    score: caseItem.score,
    quality: caseItem.quality,
    severity: caseItem.severity,
    finalAction: option.label,
    securityRisk: caseItem.securityRisk,
    resourceUsed: option.resource,
    verification: caseItem.revealed.includes("verify") ? "Documented" : "Not documented",
    diagnosis: caseItem.diagnosis ? labelFor(diagnosisOptions, caseItem.diagnosis) : "Missing",
    category: caseItem.category ? labelFor(categoryOptions, caseItem.category) : "Missing",
    priority: caseItem.priority || "Missing",
    troubleshooting: chosenTroubleshootingLabels(caseItem),
    readinessLabel: readiness.label,
    readinessWarnings: readiness.confirmationWarnings.length
      ? readiness.confirmationWarnings.map((warning) => warning.text)
      : readiness.warnings.map((warning) => warning.text),
    lesson: lessonForCase(caseItem),
    reasons: caseItem.evaluation.reasons,
    checks: { ...caseItem.evaluation.checks },
    audit: caseItem.audit.slice(0, 6),
    followUpGenerated: !caseItem.isFollowUp
  };
}

function isMissReason(reason) {
  return /did not|should have|wrong owner|without|violated|violation|unnecessary|, but /i.test(reason);
}

function confirmCloseWarning() {
  if (!pendingResolutionId) {
    hideCloseWarning();
    return;
  }

  const resolutionId = pendingResolutionId;
  const current = selectedCase();
  const readiness = closeReadinessFor(current, resolutionId);
  if (current) {
    addAudit(current, "Pre-close warning acknowledged", readiness.confirmationWarnings.map((warning) => warning.text).join(" "));
  }
  hideCloseWarning();
  resolveCurrent(resolutionId, readiness);
}

function correctiveResolutionFor(caseItem) {
  const byCategory = {
    security: "security",
    access: "security",
    apps: "apps",
    network: "network",
    hardware: "dispatch",
    asset: "dispatch"
  };
  return byCategory[caseItem.correctCategory] || "apps";
}

function followUpTitle(caseItem, good) {
  if (good) {
    return caseItem.securityRisk
      ? `Closure audit: ${caseItem.title}`
      : `User confirmation: ${caseItem.title}`;
  }
  if (caseItem.severity === "Major" && caseItem.securityRisk) {
    return `Security review: ${caseItem.title}`;
  }
  if (caseItem.severity === "Major") {
    return `Incident review: ${caseItem.title}`;
  }
  if (caseItem.correctPriority === "P1" || caseItem.risk.sla === "Critical") {
    return `Manager complaint: ${caseItem.title}`;
  }
  return `Corrective follow-up: ${caseItem.title}`;
}

function makeFollowUpCase(caseItem, good, minute) {
  const correctiveOwner = caseItem.securityRisk ? "Security" : "Service owner";
  const correctiveResolution = correctiveResolutionFor(caseItem);
  const severity = caseItem.severity || (good ? "Minor" : "Moderate");
  const originDecision = `${chosenResolutionLabel(caseItem)} after ${chosenTroubleshootingLabels(caseItem)}`;
  const followTitle = followUpTitle(caseItem, good);
  const originTag = `From: ${caseItem.title.split(":")[0].slice(0, 18)}`;
  const missedWarning = warningSummaryFor(caseItem);
  const consequenceSummary = good ? caseItem.consequence.good : caseItem.consequence.bad;
  const consequenceReason = consequenceReasonFor(caseItem, good);
  return {
    id: `follow-${caseItem.id}-${minute}-${good ? "closure" : "review"}`,
    arrival: minute,
    channel: "Follow-up",
    title: followTitle,
    requester: good ? "Supervisor desk" : (severity === "Major" ? "Incident manager" : "Team manager"),
    department: caseItem.department,
    location: caseItem.location,
    ruleTags: caseItem.ruleTags || [],
    signals: good
      ? ["Follow-up", "Closure", originTag]
      : ["Follow-up", `${severity} review`, caseItem.securityRisk ? "Security risk" : "SLA risk"],
    risk: {
      security: good ? "Low" : (caseItem.securityRisk ? "High" : "Medium"),
      impact: good ? "Handoff quality" : `${severity} corrective work`,
      verification: "Ticket-linked",
      sla: good ? "Low" : (severity === "Major" ? "Critical" : "Rising")
    },
    report: good
      ? "The incident is stable. Confirm the user impact is closed, document what changed, and leave a clean handoff."
      : "The earlier decision created fallout. Re-check the record, contain remaining risk, and route the corrective action.",
    facts: {
      Original: caseItem.title,
      "Original close": originDecision,
      "Missed warning": missedWarning,
      Consequence: consequenceSummary,
      "Why it mattered": consequenceReason,
      "Close quality": `${caseItem.quality} / ${severity}`,
      "Original score": String(caseItem.score),
      Category: labelFor(categoryOptions, caseItem.correctCategory),
      Outcome: good ? "Closure audit" : "Corrective follow-up"
    },
    evidence: [
      {
        source: good ? "Closure note" : `${severity} escalation`,
        text: good
          ? `${consequenceSummary} Why it mattered: ${consequenceReason} Confirm notes and user impact before archiving.`
          : `${consequenceSummary} Why it mattered: ${consequenceReason} Original close was ${caseItem.quality}: ${caseItem.evaluation.reasons.slice(-2).join(" ")}`,
        tone: good ? "good" : "risk",
        fits: [caseItem.correctDiagnosis]
      }
    ],
    reveals: {
      verify: { source: "Ticket link", text: "The follow-up is tied to the original case and requester history.", tone: "good", fits: [caseItem.correctDiagnosis] },
      question: { source: "User check", text: good ? "The affected team confirms service is stable." : "The affected team reports the issue is still creating work.", tone: good ? "good" : "risk" },
      diagnostics: { source: "Health check", text: good ? "No new matching alerts are active." : `${correctiveOwner} still needs the remaining risk routed.`, tone: good ? "good" : "risk" },
      records: { source: "Case review", text: "The missing piece is a clear note trail and owner handoff.", tone: "good" }
    },
    minigames: {
      call: {
        opener: {
          text: good ? "Calling back about the earlier ticket. What do you need from me?" : "This is about the earlier ticket. It's still causing problems for us.",
          mood: good ? "calm" : "stressed"
        },
        questions: [
          {
            ask: "Is the issue still affecting your team?",
            answer: good ? "No, it's been stable since the fix. Thanks for checking." : "Yes. We're still working around it, and it's costing us time.",
            mood: good ? "calm" : "stressed",
            useful: true
          },
          { ask: "Can you resend the original ticket?", answer: "It's linked to this one. You should already have it.", mood: "calm" },
          { ask: "Who else should I loop in?", answer: "Same team as before. Nothing new there.", mood: "calm" }
        ]
      },
      verify: {
        labels: ["Follow-up says", "Original ticket"],
        rows: [
          { field: "Linked ticket", claimed: caseItem.title, record: caseItem.title },
          { field: "Original requester", claimed: caseItem.requester, record: caseItem.requester },
          { field: "Department", claimed: caseItem.department, record: caseItem.department }
        ]
      }
    },
    correctPriority: good ? "P4" : (caseItem.securityRisk ? "P2" : "P3"),
    correctDiagnosis: caseItem.correctDiagnosis,
    suspects: caseItem.suspects,
    correctCategory: caseItem.correctCategory,
    correctTroubleshooting: ["document_notes"],
    correctResolution: good ? "monitor" : correctiveResolution,
    acceptAlso: good ? ["remote_fix"] : ["dispatch"],
    securityRisk: !good && caseItem.securityRisk,
    isFollowUp: true,
    origin: {
      id: caseItem.id,
      title: caseItem.title,
      decision: originDecision,
      missedWarning,
      consequence: consequenceSummary,
      quality: caseItem.quality,
      severity
    },
    consequence: {
      good: "The follow-up is documented and closed cleanly.",
      bad: "The follow-up stayed muddy and the next analyst has to reopen it."
    },
    status: "pending",
    revealed: ["initial"],
    audit: [
      { minute, title: "Follow-up opened", text: `${followTitle} generated from ${caseItem.title}` },
      { minute: state.time, title: "Original decision", text: `${originDecision} / ${caseItem.quality} / ${severity}` }
    ],
    diagnosis: null,
    category: null,
    priority: null,
    troubleshooting: [],
    resolution: null,
    score: null,
    quality: null,
    severity: null
  };
}

function metricChangesForEvaluation(caseItem, option, evaluation, cleanClose) {
  if (cleanClose) {
    return {
      trust: 4,
      sla: caseItem.correctPriority === caseItem.priority ? 5 : 1,
      security: caseItem.securityRisk ? 6 : 1,
      budget: option.resource ? -2 : 1
    };
  }

  const severityPenalty = evaluation.severity === "Major" ? 2 : evaluation.severity === "Moderate" ? 1 : 0;
  return {
    trust: -5 - severityPenalty,
    sla: (caseItem.correctPriority === caseItem.priority ? -2 : -7) - severityPenalty,
    security: (caseItem.securityRisk ? -8 : -2) - (severityPenalty * 2),
    budget: (option.resource ? -5 : -3) - severityPenalty
  };
}

function applyResolutionConsequences(caseItem, option, evaluation) {
  const cleanClose = evaluation.quality === "Clean";
  const prefix = cleanClose ? "Clean close" : evaluation.quality;
  const consequenceReason = consequenceReasonFor(caseItem, cleanClose);
  const feedTags = ["Immediate"];
  if (evaluation.checks.policyViolation) {
    feedTags.push("Policy");
  }
  addFeed(
    prefix,
    `${caseItem.title}: ${option.label}. ${evaluation.severity} consequence risk. Why it mattered: ${consequenceReason}`,
    cleanClose ? "good" : "bad",
    state.time,
    evaluation.severity,
    feedTags
  );

  const immediateChanges = metricChangesForEvaluation(caseItem, option, evaluation, cleanClose);
  Object.entries(immediateChanges).forEach(([metric, amount]) => changeMetric(metric, amount));

  const delay = cleanClose ? 28 : evaluation.severity === "Major" ? 18 : 36;
  const followUpMinute = state.time + delay;
  const scheduledItem = {
    minute: followUpMinute,
    title: cleanClose ? "Closure confirmed" : `${evaluation.severity} consequence landed`,
    text: `${cleanClose ? caseItem.consequence.good : caseItem.consequence.bad} Why it mattered: ${consequenceReason}`,
    tone: cleanClose ? "good" : "bad",
    severity: evaluation.severity,
    tags: cleanClose ? ["Delayed"] : (evaluation.checks.policyViolation ? ["Delayed", "Policy"] : ["Delayed"]),
    metricChanges: cleanClose
      ? { trust: 2 }
      : {
        trust: evaluation.severity === "Major" ? -7 : -5,
        sla: evaluation.severity === "Major" ? -7 : -4,
        security: caseItem.securityRisk ? (evaluation.severity === "Major" ? -6 : -3) : 0
      }
  };

  if (!caseItem.isFollowUp) {
    scheduledItem.followUp = makeFollowUpCase(caseItem, cleanClose, followUpMinute);
    scheduledItem.tags.push("Follow-up");
    scheduledItem.text += cleanClose
      ? " A closure follow-up entered the queue."
      : " A corrective follow-up entered the queue.";
  }

  state.scheduled.push(scheduledItem);
  addAudit(caseItem, "Consequence scheduled", `${scheduledItem.title} at ${formatTime(followUpMinute)}`);
}

function endShift() {
  hideCloseWarning();
  
  if (state.shiftEnded) {
    emit("summary");
    return;
  }
  state.shiftEnded = true;
  state.shiftEndMinute = state.time;
  const unresolved = openCases().length;
  if (unresolved > 0) {
    changeMetric("sla", -unresolved * 5);
    addFeed("Shift closed with open work", `${unresolved} incident${unresolved === 1 ? "" : "s"} rolled to the next analyst.`, "bad");
  }
  while (state.scheduled.length) {
    const nextMinute = Math.min(...state.scheduled.map((item) => item.minute));
    state.time = Math.max(state.time, nextMinute);
    processScheduled();
  }
  // Draining consequences moves the clock; put it back so the board shows the moment the shift ended.
  state.time = state.shiftEndMinute;
  emit("change");
  emit("summary");
}

function gradeLabel(score) {
  if (score >= 86) return "Calm under pressure";
  if (score >= 70) return "Competent shift";
  if (score >= 52) return "Messy but survivable";
  return "Incident review scheduled";
}

function shiftSummary() {
  const avg = Math.round(Object.values(state.metrics).reduce((sum, value) => sum + value, 0) / 4);
  const modifier = modifierById(state.activeModifier);
  const shiftEndMinute = state.shiftEndMinute ?? state.time;
  const shiftCases = state.cases.filter((item) => item.arrival <= shiftEndMinute);
  const resolved = shiftCases.filter((item) => item.status === "resolved").length;
  const reviews = state.reviews;
  const clean = reviews.filter((item) => item.quality === "Clean").length;
  const risky = reviews.filter((item) => item.quality === "Risky").length;
  const incomplete = reviews.filter((item) => item.quality === "Incomplete").length;
  const policy = reviews.filter((item) => item.quality === "Policy Violation").length;
  const major = reviews.filter((item) => item.severity === "Major").length;
  const followUps = state.cases.filter((item) => item.isFollowUp).length;
  const riskyFollowUps = state.cases.filter((item) => item.isFollowUp && item.origin?.quality !== "Clean").length;
  const warningsAcknowledged = state.cases.reduce((sum, item) => sum + (item.audit || []).filter((entry) => entry.title === "Pre-close warning acknowledged").length, 0);
  const policyWarningsAvoided = reviews.filter((item) => item.quality !== "Policy Violation" && (item.readinessWarnings || []).some((warning) => warning.includes("Would violate") || warning.includes("Security-sensitive"))).length;
  const slaBreaches = state.cases.filter((item) => item.slaBreached).length;
  const postponed = shiftCases.filter((item) => item.holdUsed).length;
  const stillHeld = shiftCases.filter((item) => item.onHold).length;
  const repeatedPattern = repeatedPatternFor(shiftCases.filter((item) => !item.isFollowUp));
  const skills = skillBreakdownForReviews(reviews);
  const narrative = skillNarrative(skills);
  const replayOptions = shiftModifiers.filter((item) => item.id !== state.activeModifier).slice(0, 3);
  const best = reviews.filter((item) => item.score !== null).sort((a, b) => b.score - a.score)[0];
  const worst = reviews.filter((item) => item.quality !== "Clean").sort((a, b) => a.score - b.score)[0];

  return { avg, modifier, shiftEndMinute, shiftCases, resolved, reviews, clean, risky, incomplete, policy, major, followUps, riskyFollowUps, warningsAcknowledged, policyWarningsAvoided, slaBreaches, postponed, stillHeld, repeatedPattern, skills, narrative, replayOptions, best, worst };
}

function restartGame(modifierId = "standard") {
  state = buildInitialState(modifierId);
  hideCloseWarning();
  
  emit("restart");
  unlockArrivals();
  emit("change");
}

function queueOrder(items) {
  const open = items.filter(workable).sort((a, b) => slaDueMinute(a) - slaDueMinute(b) || a.arrival - b.arrival);
  const held = items.filter((item) => item.onHold).sort((a, b) => a.holdUntil - b.holdUntil);
  const closed = items.filter((item) => item.status === "resolved").sort((a, b) => b.arrival - a.arrival);
  return { active: [...open, ...held], closed };
}


let pendingResolutionId = null;
const listeners = new Set();

function emit(type, detail) {
  listeners.forEach((listener) => listener(type, detail));
}

function hideCloseWarning() {
  pendingResolutionId = null;
}

function selectTicket(id) {
  const ticket = availableCases().find((item) => item.id === id);
  if (!ticket) return;
  hideCloseWarning();
  state.selectedId = ticket.id;
  syncSelectionFromCase(ticket);
  emit("change");
}

function waitForWork() {
  if (!availableCases().length && futureCases().length) {
    const nextArrival = Math.min(...futureCases().map((item) => item.arrival));
    advance(Math.max(1, nextArrival - state.time));
    return;
  }
  advance(10);
}

unlockArrivals();

return {
  get state() { return state; },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  START_MINUTE,
  HOLD_MINUTES,
  priorities,
  priorityGuide,
  resolutionGroups,
  diagnosisOptions,
  categoryOptions,
  troubleshootingOptions,
  resolutionOptions,
  investigationActions,
  channelStatus,
  rules,
  formatTime,
  labelFor,
  evidenceCount,
  evidenceTotal,
  workable,
  classificationUnlocked,
  requirementItems,
  stageLabel,
  signalTags,
  activeRules,
  relevantRulesFor,
  strongestRuleFor,
  closeReadinessFor,
  resourceExhausted,
  finalActionHintFor,
  availableCases,
  futureCases,
  openCases,
  selectedCase,
  pct,
  strongestPattern,
  advance,
  slaDueMinute,
  holdCostFor,
  describeHoldCost,
  postponeCurrent,
  resumeCurrent,
  currentStage,
  missingClassificationTarget,
  nextActionFor,
  reveal,
  choosePriority,
  chooseDiagnosis,
  evidenceFit,
  foundEvidence,
  evidenceFitSummary,
  chooseCategory,
  toggleTroubleshooting,
  requestResolve,
  isMissReason,
  confirmCloseWarning,
  endShift,
  gradeLabel,
  shiftSummary,
  restartGame,
  queueOrder,
  hideCloseWarning,
  selectTicket,
  waitForWork,
  cancelCloseWarning: hideCloseWarning
};
})();
