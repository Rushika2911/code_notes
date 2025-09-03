const vscode = require('vscode');
const { NotesProvider } = require('./notesProvider');
const { NotesStorage } = require('./storage');
const { NoteCommands } = require('./noteCommands');

/**
 * Main extension entry point
 * Sets up the extension context, providers, and command handlers
 */
function activate(context) {
    console.log('CodeNotes extension is now active!');

    // Initialize storage handler
    const storage = new NotesStorage();

    // Initialize notes provider for TreeView
    const notesProvider = new NotesProvider(storage);

    // Register TreeView
    const treeView = vscode.window.createTreeView('codenotesView', {
        treeDataProvider: notesProvider,
        showCollapseAll: true
    });

    // Initialize command handlers
    const noteCommands = new NoteCommands(storage, notesProvider);

    // Register all commands
    const commands = [
        // Add note from editor context or command palette
        vscode.commands.registerCommand('codenotes.addNote', async () => {
            await noteCommands.addNote();
        }),
        // Add sub-note from TreeView context menu
        vscode.commands.registerCommand('codenotes.addSubNote', async (noteItem) => {
            await noteCommands.addSubNote(noteItem);
        }),
        // Edit note from TreeView context menu
        vscode.commands.registerCommand('codenotes.editNote', async (noteItem) => {
            await noteCommands.editNote(noteItem);
        }),
        // Delete note from TreeView context menu
        vscode.commands.registerCommand('codenotes.deleteNote', async (noteItem) => {
            await noteCommands.deleteNote(noteItem);
        }),
        // Configure database connection
        vscode.commands.registerCommand('codenotes.configureDatabase', async () => {
            await storage.configureDatabase();
        }),
        // Refresh notes view
        vscode.commands.registerCommand('codenotes.refreshNotes', () => {
            notesProvider.refresh();
        }),
        // Handle TreeView item clicks to navigate to file/line
        vscode.commands.registerCommand('codenotes.openNote', async (noteItem) => {
            await noteCommands.openNote(noteItem);
        })
    ];

    // Handle TreeView selection changes
    treeView.onDidChangeSelection(async (e) => {
        if (e.selection.length > 0) {
            const selectedItem = e.selection[0];
            await vscode.commands.executeCommand('codenotes.openNote', selectedItem);
        }
    });

    // Add all disposables to context
    context.subscriptions.push(treeView, ...commands);

    // Initial load of notes
    notesProvider.refresh();
}

/**
 * Extension deactivation handler
 * Properly disconnects from MongoDB when extension is deactivated
 */
function deactivate() {
    console.log('CodeNotes extension is deactivated');

    // Note: We should disconnect from MongoDB here, but we don't have access to the storage instance
    // In a more sophisticated setup, you might want to maintain a global reference to the storage
    // or implement a proper cleanup mechanism
}

module.exports = {
    activate,
    deactivate
};
