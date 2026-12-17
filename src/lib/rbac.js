// Role-Based Access Control: one permission matrix shared by the UI (menus,
// buttons) and the issue algorithm (server-side check mirrored in schema.sql).
export const PERMISSIONS = {
  'dashboard.view':     ['admin', 'manager'],
  'pharmacist.view':    ['pharmacist', 'admin'],
  'inventory.view':     ['admin', 'pharmacist', 'manager', 'doctor'],
  'inventory.receive':  ['admin', 'manager'],
  'inventory.issue':    ['admin', 'pharmacist'],
  'inventory.dispose':  ['admin', 'manager'],
  'controlled.issue':   ['admin', 'pharmacist'],      // Schedule H1 / X
  'prescription.create':['doctor', 'admin'],
  'doctor.view':        ['doctor', 'admin'],             // doctor's desk
  'patients.register':  ['doctor', 'admin', 'pharmacist'],
  'scan.use':           ['admin', 'pharmacist', 'manager'],
  'network.view':       ['admin', 'pharmacist', 'manager', 'doctor', 'patient'],
  'shop.use':           ['patient'],                     // patient portal
  'orders.place':       ['patient'],
  'orders.fulfil':      ['admin', 'pharmacist'],
  'reports.view':       ['admin', 'manager'],
  'reports.export':     ['admin', 'manager'],
  'alerts.manage':      ['admin', 'manager'],
  'backup.manage':      ['admin'],
  'audit.view':         ['admin'],
  'users.manage':       ['admin'],
  'about.view':         ['admin', 'pharmacist', 'manager', 'doctor', 'patient'],
}

export const can = (user, perm) => !!user && user.active !== false && (PERMISSIONS[perm] || []).includes(user.role)

export const PERM_LABELS = {
  'dashboard.view': 'View KPI dashboard', 'pharmacist.view': 'Pharmacist console', 'inventory.view': 'View inventory',
  'inventory.receive': 'Receive stock (GRN)', 'inventory.issue': 'Issue / dispatch medicine', 'inventory.dispose': 'Dispose expired stock',
  'controlled.issue': 'Dispatch Schedule H1/X', 'prescription.create': 'Write prescriptions', 'scan.use': 'Scanner',
  'network.view': 'Nearby pharmacy stock', 'reports.view': 'View reports', 'reports.export': 'Export reports',
  'alerts.manage': 'Manage email/SMS schedules', 'backup.manage': 'Backup & restore', 'audit.view': 'Audit trail', 'users.manage': 'Manage users & roles', 'doctor.view': "Doctor's desk", 'patients.register': 'Register new patients',
  'shop.use': 'Patient portal', 'about.view': 'About the project', 'orders.place': 'Place online orders', 'orders.fulfil': 'Fulfil online orders',
}
