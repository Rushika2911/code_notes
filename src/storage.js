const vscode = require('vscode');
const { MongoClient, ObjectId } = require('mongodb');

/**
 * Storage handler for notes using MongoDB Atlas
 * Manages reading/writing notes to/from MongoDB Atlas cloud database
 */
class NotesStorage {
    constructor() {
        this.client = null;
        this.db = null;
        this.collection = null;
        // Generate workspace ID based on workspace folder path
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        this.workspaceId = workspaceFolder
            ? Buffer.from(workspaceFolder.uri.fsPath).toString('base64').slice(0, 16)
            : 'default';
    }

    /**
     * Get database configuration from VS Code settings or prompt user
     */
    async getDatabaseConfig() {
        const config = vscode.workspace.getConfiguration('codenotes');

        let connectionString = config.get('mongoConnectionString');
        let databaseName = config.get('databaseName') || 'codenotes';
        let collectionName = config.get('collectionName') || 'notes';

        // If connection string is not configured, prompt user
        if (!connectionString) {
            const shouldConfigure = await vscode.window.showInformationMessage(
                'MongoDB connection not configured. Would you like to configure it now?',
                'Configure', 'Cancel'
            );
            if (shouldConfigure === 'Configure') {
                return await this.promptForConfiguration();
            }
            return null;
        }
        return { connectionString, databaseName, collectionName };
    }

    /**
     * Prompt user for MongoDB configuration
     */
    async promptForConfiguration() {
        // Get MongoDB connection string
        const connectionString = await vscode.window.showInputBox({
            prompt: 'Enter MongoDB Atlas connection string',
            placeHolder: 'mongodb+srv://username:password@cluster.mongodb.net/',
            password: true,
            validateInput: (value) => {
                if (!value || !value.startsWith('mongodb')) {
                    return 'Please enter a valid MongoDB connection string';
                }
                return null;
            }
        });
        if (!connectionString) {
            return null;
        }
        // Get database name (optional, defaults to 'codenotes')
        const databaseName = await vscode.window.showInputBox({
            prompt: 'Enter database name (optional)',
            placeHolder: 'codenotes',
            value: 'codenotes'
        }) || 'codenotes';
        // Get collection name (optional, defaults to 'notes')
        const collectionName = await vscode.window.showInputBox({
            prompt: 'Enter collection name (optional)',
            placeHolder: 'notes',
            value: 'notes'
        }) || 'notes';
        // Save configuration to VS Code settings
        const config = vscode.workspace.getConfiguration('codenotes');
        await config.update('mongoConnectionString', connectionString, vscode.ConfigurationTarget.Workspace);
        await config.update('databaseName', databaseName, vscode.ConfigurationTarget.Workspace);
        await config.update('collectionName', collectionName, vscode.ConfigurationTarget.Workspace);
        vscode.window.showInformationMessage('Database configuration saved successfully!');
        return { connectionString, databaseName, collectionName };
    }

    /**
     * Initialize MongoDB connection
     */
    async initializeConnection() {
        try {
            if (this.client && this.db && this.collection) {
                return true; // Already connected
            }
            const config = await this.getDatabaseConfig();
            if (!config) {
                return false;
            }
            // Create MongoDB client
            this.client = new MongoClient(config.connectionString);

            // Connect to MongoDB
            await this.client.connect();

            // Get database and collection
            this.db = this.client.db(config.databaseName);
            this.collection = this.db.collection(config.collectionName);
            // Create indexes for better performance
            await this.collection.createIndex({ workspaceId: 1, id: 1 });
            await this.collection.createIndex({ workspaceId: 1, 'children.id': 1 });
            console.log('Successfully connected to MongoDB Atlas');
            return true;
        } catch (error) {
            console.error('Failed to connect to MongoDB:', error);
            vscode.window.showErrorMessage(`Failed to connect to MongoDB: ${error}`);
            return false;
        }
    }

    /**
     * Disconnect from MongoDB
     */
    async disconnect() {
        try {
            if (this.client) {
                await this.client.close();
                this.client = null;
                this.db = null;
                this.collection = null;
                console.log('Disconnected from MongoDB Atlas');
            }
        } catch (error) {
            console.error('Error disconnecting from MongoDB:', error);
        }
    }

    /**
     * Load all notes from MongoDB for the current workspace
     */
    async getAllNotes() {
        try {
            if (!(await this.initializeConnection())) {
                return [];
            }
            if (!this.collection) {
                return [];
            }
            const notes = await this.collection
                .find({ workspaceId: this.workspaceId })
                .sort({ createdAt: 1 })
                .toArray();
            return notes;
        } catch (error) {
            console.error('Failed to load notes from MongoDB:', error);
            vscode.window.showErrorMessage(`Failed to load notes: ${error}`);
            return [];
        }
    }

    /**
     * Save all notes to MongoDB (used for bulk operations)
     */
    async saveAllNotes(notes) {
        try {
            if (!(await this.initializeConnection())) {
                return false;
            }
            if (!this.collection) {
                return false;
            }
            // Delete existing notes for this workspace
            await this.collection.deleteMany({ workspaceId: this.workspaceId });
            // Insert new notes if any exist
            if (notes.length > 0) {
                const notesWithWorkspace = notes.map(note => ({
                    ...note,
                    workspaceId: this.workspaceId
                }));
                await this.collection.insertMany(notesWithWorkspace);
            }
            return true;
        } catch (error) {
            console.error('Failed to save notes to MongoDB:', error);
            vscode.window.showErrorMessage(`Failed to save notes: ${error}`);
            return false;
        }
    }

    /**
     * Add a new note to MongoDB
     */
    async addNote(note) {
        try {
            if (!(await this.initializeConnection())) {
                return undefined;
            }
            if (!this.collection) {
                return undefined;
            }
            const timestamp = new Date().toISOString();
            const newNote = {
                ...note,
                id: this.generateId(),
                children: [],
                createdAt: timestamp,
                updatedAt: timestamp,
                workspaceId: this.workspaceId
            };
            const result = await this.collection.insertOne(newNote);
            newNote._id = result.insertedId;
            return newNote;
        } catch (error) {
            console.error('Failed to add note to MongoDB:', error);
            vscode.window.showErrorMessage(`Failed to add note: ${error}`);
            return undefined;
        }
    }

    /**
     * Add a sub-note to an existing note in MongoDB
     */
    async addSubNote(parentId, subNote) {
        try {
            if (!(await this.initializeConnection())) {
                return undefined;
            }
            if (!this.collection) {
                return undefined;
            }
            const timestamp = new Date().toISOString();
            const newSubNote = {
                ...subNote,
                id: `${parentId}.${this.generateId()}`,
                children: [],
                createdAt: timestamp,
                updatedAt: timestamp,
                workspaceId: this.workspaceId
            };
            // Find parent note and add sub-note to its children array
            const result = await this.collection.updateOne(
                { workspaceId: this.workspaceId, id: parentId },
                {
                    $push: { children: newSubNote },
                    $set: { updatedAt: timestamp }
                }
            );
            if (result.modifiedCount > 0) {
                return newSubNote;
            } else {
                // Try to find parent in nested children and update
                const notes = await this.getAllNotes();
                const updated = this.addSubNoteRecursive(notes, parentId, newSubNote);

                if (updated && await this.saveAllNotes(notes)) {
                    return newSubNote;
                }
            }
        } catch (error) {
            console.error('Failed to add sub-note to MongoDB:', error);
            vscode.window.showErrorMessage(`Failed to add sub-note: ${error}`);
        }
        return undefined;
    }

    /**
     * Update an existing note in MongoDB
     */
    async updateNote(noteId, updates) {
        try {
            if (!(await this.initializeConnection())) {
                return false;
            }
            if (!this.collection) {
                return false;
            }
            const timestamp = new Date().toISOString();
            const updateData = {
                ...updates,
                updatedAt: timestamp
            };
            // Try to update top-level note first
            const result = await this.collection.updateOne(
                { workspaceId: this.workspaceId, id: noteId },
                { $set: updateData }
            );
            if (result.modifiedCount > 0) {
                return true;
            }
            // If not found at top level, search in nested children
            const notes = await this.getAllNotes();
            const updated = this.updateNoteRecursive(notes, noteId, updateData);

            if (updated) {
                return await this.saveAllNotes(notes);
            }
        } catch (error) {
            console.error('Failed to update note in MongoDB:', error);
            vscode.window.showErrorMessage(`Failed to update note: ${error}`);
        }
        return false;
    }

    /**
     * Delete a note and all its sub-notes from MongoDB
     */
    async deleteNote(noteId) {
        try {
            if (!(await this.initializeConnection())) {
                return false;
            }
            if (!this.collection) {
                return false;
            }
            // Try to delete top-level note first
            const result = await this.collection.deleteOne({
                workspaceId: this.workspaceId,
                id: noteId
            });
            if (result.deletedCount > 0) {
                return true;
            }
            // If not found at top level, search and remove from nested children
            const notes = await this.getAllNotes();
            const updated = this.deleteNoteRecursive(notes, noteId);

            if (updated) {
                return await this.saveAllNotes(notes);
            }
        } catch (error) {
            console.error('Failed to delete note from MongoDB:', error);
            vscode.window.showErrorMessage(`Failed to delete note: ${error}`);
        }
        return false;
    }

    /**
     * Find a note by ID in MongoDB
     */
    async findNote(noteId) {
        try {
            if (!(await this.initializeConnection())) {
                return undefined;
            }
            if (!this.collection) {
                return undefined;
            }
            // Try to find top-level note first
            const note = await this.collection.findOne({
                workspaceId: this.workspaceId,
                id: noteId
            });
            if (note) {
                return note;
            }
            // Search in nested children
            const notes = await this.getAllNotes();
            return this.findNoteRecursive(notes, noteId);
        } catch (error) {
            console.error('Failed to find note in MongoDB:', error);
            return undefined;
        }
    }

    /**
     * Configure database connection (command handler)
     */
    async configureDatabase() {
        const config = await this.promptForConfiguration();
        if (config) {
            // Test the connection
            this.client = null; // Reset connection to use new config
            this.db = null;
            this.collection = null;

            const connected = await this.initializeConnection();
            if (connected) {
                vscode.window.showInformationMessage('Database connection configured and tested successfully!');
            }
        }
    }

    /**
     * Generate a unique ID for a note
     */
    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }

    /**
     * Recursively add a sub-note to the correct parent
     */
    addSubNoteRecursive(notes, parentId, subNote) {
        for (const note of notes) {
            if (note.id === parentId) {
                note.children.push(subNote);
                note.updatedAt = new Date().toISOString();
                return true;
            }
            if (note.children && this.addSubNoteRecursive(note.children, parentId, subNote)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Recursively update a note
     */
    updateNoteRecursive(notes, noteId, updates) {
        for (const note of notes) {
            if (note.id === noteId) {
                Object.assign(note, updates);
                return true;
            }
            if (note.children && this.updateNoteRecursive(note.children, noteId, updates)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Recursively delete a note
     */
    deleteNoteRecursive(notes, noteId) {
        for (let i = 0; i < notes.length; i++) {
            if (notes[i].id === noteId) {
                notes.splice(i, 1);
                return true;
            }
            if (notes[i].children && this.deleteNoteRecursive(notes[i].children, noteId)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Recursively find a note by ID
     */
    findNoteRecursive(notes, noteId) {
        for (const note of notes) {
            if (note.id === noteId) {
                return note;
            }
            if (note.children) {
                const found = this.findNoteRecursive(note.children, noteId);
                if (found) {
                    return found;
                }
            }
        }
        return undefined;
    }
}

module.exports = { NotesStorage };
