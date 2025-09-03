const vscode = require('vscode');
const path = require('path');
const { NotesStorage, Note } = require('./storage');

/**
 * Tree item representing a note in the sidebar
 * Extends vscode.TreeItem to provide custom display and interaction
 */
class NoteItem extends vscode.TreeItem {
    /**
     * @param {Note} note
     * @param {vscode.TreeItemCollapsibleState} collapsibleState
     * @param {NoteItem} parent
     */
    constructor(note, collapsibleState, parent) {
        super(note.content, collapsibleState);
        
        this.note = note;
        this.collapsibleState = collapsibleState;
        this.parent = parent;
        
        this.tooltip = this.buildTooltip();
        this.description = this.buildDescription();
        this.contextValue = 'noteItem';
        
        // Set icon based on whether it has file location or not
        if (note.file) {
            this.iconPath = new vscode.ThemeIcon('note');
        } else {
            this.iconPath = new vscode.ThemeIcon('comment');
        }

        // Make item clickable to open associated file/line
        if (note.file) {
            this.command = {
                command: 'codenotes.openNote',
                title: 'Open Note',
                arguments: [this]
            };
        }
    }

    /**
     * Build tooltip showing note details
     * @returns {string}
     */
    buildTooltip() {
        let tooltip = this.note.content;
        if (this.note.file) {
            tooltip += `\n\nFile: ${this.note.file}`;
            if (this.note.line !== undefined) {
                tooltip += `\nLine: ${this.note.line + 1}`; // Display line numbers as 1-based
            }
        }
        if (this.note.children && this.note.children.length > 0) {
            tooltip += `\n\n${this.note.children.length} sub-note(s)`;
        }
        return tooltip;
    }

    /**
     * Build description showing file info
     * @returns {string}
     */
    buildDescription() {
        if (this.note.file) {
            const fileName = path.basename(this.note.file);
            if (this.note.line !== undefined) {
                return `${fileName}:${this.note.line + 1}`;
            }
            return fileName;
        }
        return '';
    }
}

/**
 * Tree data provider for notes sidebar
 * Manages the hierarchical display of notes and sub-notes
 */
class NotesProvider {
    /**
     * @param {NotesStorage} storage
     */
    constructor(storage) {
        this.storage = storage;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    }

    /**
     * Refresh the tree view
     */
    refresh() {
        this._onDidChangeTreeData.fire();
    }

    /**
     * Get tree item representation of a note
     * @param {NoteItem} element
     * @returns {vscode.TreeItem}
     */
    getTreeItem(element) {
        return element;
    }

    /**
     * Get children of a tree element (notes or sub-notes)
     * @param {NoteItem} element
     * @returns {Promise<NoteItem[]>}
     */
    async getChildren(element) {
        if (!element) {
            // Root level - return all top-level notes
            const notes = await this.storage.getAllNotes();
            return this.buildNoteItems(notes);
        } else {
            // Return children of the selected note
            return this.buildNoteItems(element.note.children || [], element);
        }
    }

    /**
     * Build NoteItem objects from Note data
     * @param {Note[]} notes
     * @param {NoteItem} parent
     * @returns {NoteItem[]}
     */
    buildNoteItems(notes, parent) {
        return notes.map(note => {
            const hasChildren = note.children && note.children.length > 0;
            const collapsibleState = hasChildren 
                ? vscode.TreeItemCollapsibleState.Collapsed 
                : vscode.TreeItemCollapsibleState.None;
            
            return new NoteItem(note, collapsibleState, parent);
        });
    }

    /**
     * Get parent of a tree element (for navigation)
     * @param {NoteItem} element
     * @returns {NoteItem | undefined}
     */
    getParent(element) {
        return element.parent;
    }

    /**
     * Find a note item by ID in the tree
     * @param {string} noteId
     * @returns {Promise<NoteItem | undefined>}
     */
    async findNoteItem(noteId) {
        const notes = await this.storage.getAllNotes();
        return this.findNoteItemRecursive(notes, noteId);
    }

    /**
     * Recursively search for a note item by ID
     * @param {Note[]} notes
     * @param {string} noteId
     * @param {NoteItem} parent
     * @returns {NoteItem | undefined}
     */
    findNoteItemRecursive(notes, noteId, parent) {
        for (const note of notes) {
            if (note.id === noteId) {
                const hasChildren = note.children && note.children.length > 0;
                const collapsibleState = hasChildren 
                    ? vscode.TreeItemCollapsibleState.Collapsed 
                    : vscode.TreeItemCollapsibleState.None;
                
                return new NoteItem(note, collapsibleState, parent);
            }

            if (note.children && note.children.length > 0) {
                const noteItem = new NoteItem(
                    note, 
                    vscode.TreeItemCollapsibleState.Collapsed, 
                    parent
                );
                const found = this.findNoteItemRecursive(note.children, noteId, noteItem);
                if (found) {
                    return found;
                }
            }
        }
        return undefined;
    }
}

module.exports = {
    NotesProvider,
    NoteItem
};