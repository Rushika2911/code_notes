const vscode = require('vscode');
const path = require('path');

/**
 * Command handlers for note operations
 * Manages add, edit, delete, and navigation operations
 */
class NoteCommands {
    constructor(storage, notesProvider) {
        this.storage = storage;
        this.notesProvider = notesProvider;
    }

    /**
     * Add a new note from editor context or command palette
     */
    async addNote() {
        try {
            // Get note content from user
            const content = await vscode.window.showInputBox({
                prompt: 'Enter note content',
                placeHolder: 'What do you want to note?',
                validateInput: (value) => {
                    if (!value || value.trim().length === 0) {
                        return 'Note content cannot be empty';
                    }
                    return null;
                }
            });
            if (!content) {
                return; // User cancelled
            }
            // Get current editor context
            const editor = vscode.window.activeTextEditor;
            let file;
            let line;
            if (editor) {
                const workspaceFolder = vscode.workspace.getWorkspaceFolder(editor.document.uri);
                if (workspaceFolder) {
                    // Make file path relative to workspace root
                    file = path.relative(workspaceFolder.uri.fsPath, editor.document.uri.fsPath);
                    line = editor.selection.active.line; // 0-based line number
                }
            }
            // Create the note
            const newNote = await this.storage.addNote({
                content: content.trim(),
                file,
                line
            });
            if (newNote) {
                vscode.window.showInformationMessage(`Note added: ${content.trim()}`);
                this.notesProvider.refresh();
            }
        } catch (error) {
            console.error('Error adding note:', error);
            vscode.window.showErrorMessage(`Failed to add note: ${error}`);
        }
    }

    /**
     * Add a sub-note to an existing note
     */
    async addSubNote(parentNoteItem) {
        try {
            const content = await vscode.window.showInputBox({
                prompt: `Add sub-note to: ${parentNoteItem.note.content}`,
                placeHolder: 'Enter sub-note content',
                validateInput: (value) => {
                    if (!value || value.trim().length === 0) {
                        return 'Sub-note content cannot be empty';
                    }
                    return null;
                }
            });
            if (!content) {
                return; // User cancelled
            }
            const newSubNote = await this.storage.addSubNote(parentNoteItem.note.id, {
                content: content.trim()
                // Sub-notes don't inherit file/line from parent
            });
            if (newSubNote) {
                vscode.window.showInformationMessage(`Sub-note added: ${content.trim()}`);
                this.notesProvider.refresh();
            }
        } catch (error) {
            console.error('Error adding sub-note:', error);
            vscode.window.showErrorMessage(`Failed to add sub-note: ${error}`);
        }
    }

    /**
     * Edit an existing note
     */
    async editNote(noteItem) {
        try {
            const newContent = await vscode.window.showInputBox({
                prompt: 'Edit note content',
                value: noteItem.note.content,
                validateInput: (value) => {
                    if (!value || value.trim().length === 0) {
                        return 'Note content cannot be empty';
                    }
                    return null;
                }
            });
            if (newContent === undefined) {
                return; // User cancelled
            }
            const updated = await this.storage.updateNote(noteItem.note.id, {
                content: newContent.trim()
            });
            if (updated) {
                vscode.window.showInformationMessage('Note updated successfully');
                this.notesProvider.refresh();
            }
        } catch (error) {
            console.error('Error editing note:', error);
            vscode.window.showErrorMessage(`Failed to edit note: ${error}`);
        }
    }

    /**
     * Delete a note and all its sub-notes
     */
    async deleteNote(noteItem) {
        try {
            const hasChildren = noteItem.note.children && noteItem.note.children.length > 0;
            const childrenText = hasChildren ? ` and ${noteItem.note.children.length} sub-note(s)` : '';

            const confirmed = await vscode.window.showWarningMessage(
                `Are you sure you want to delete the note "${noteItem.note.content}"${childrenText}?`,
                { modal: true },
                'Delete'
            );
            if (confirmed !== 'Delete') {
                return; // User cancelled
            }
            const deleted = await this.storage.deleteNote(noteItem.note.id);
            if (deleted) {
                vscode.window.showInformationMessage('Note deleted successfully');
                this.notesProvider.refresh();
            }
        } catch (error) {
            console.error('Error deleting note:', error);
            vscode.window.showErrorMessage(`Failed to delete note: ${error}`);
        }
    }

    /**
     * Open/navigate to the file and line associated with a note
     */
    async openNote(noteItem) {
        try {
            const note = noteItem.note;

            if (!note.file) {
                // If no file associated, just show the note content
                vscode.window.showInformationMessage(note.content);
                return;
            }
            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
            if (!workspaceFolder) {
                vscode.window.showErrorMessage('No workspace folder found');
                return;
            }
            // Construct absolute file path
            const filePath = path.resolve(workspaceFolder.uri.fsPath, note.file);
            const fileUri = vscode.Uri.file(filePath);
            try {
                // Open the document
                const document = await vscode.workspace.openTextDocument(fileUri);
                const editor = await vscode.window.showTextDocument(document);
                // Navigate to the specific line if available
                if (note.line !== undefined) {
                    const line = Math.max(0, note.line); // Ensure line is not negative
                    const position = new vscode.Position(line, 0);
                    const range = new vscode.Range(position, position);

                    // Reveal the line and select it
                    editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
                    editor.selection = new vscode.Selection(position, position);
                }
            } catch (fileError) {
                // File might not exist anymore
                vscode.window.showWarningMessage(
                    `Could not open file: ${note.file}. The file might have been moved or deleted.`
                );
            }
        } catch (error) {
            console.error('Error opening note:', error);
            vscode.window.showErrorMessage(`Failed to open note: ${error}`);
        }
    }

    /**
     * Get file path relative to workspace
     */
    getRelativeFilePath(absolutePath) {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            return undefined;
        }

        return path.relative(workspaceFolder.uri.fsPath, absolutePath);
    }
}

module.exports = { NoteCommands };
