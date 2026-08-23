-- ============================================================================
-- Azure Tasks — Azure SQL Database schema + sample data
--
-- Run this in the Azure portal Query editor, SSMS, Azure Data Studio or sqlcmd:
--     sqlcmd -S <server>.database.windows.net -U <user> -P <password> -d <db> -i schema.sql
-- ============================================================================

IF OBJECT_ID('dbo.Tasks', 'U') IS NOT NULL DROP TABLE dbo.Tasks;
GO

CREATE TABLE dbo.Tasks (
    Id            UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Tasks_Id DEFAULT NEWID(),
    Title         NVARCHAR(200)    NOT NULL,
    Description   NVARCHAR(1000)   NULL,
    Status        NVARCHAR(20)     NOT NULL CONSTRAINT DF_Tasks_Status   DEFAULT N'Pending',
    Priority      NVARCHAR(10)     NOT NULL CONSTRAINT DF_Tasks_Priority DEFAULT N'Medium',
    CreatedBy     NVARCHAR(200)    NULL,      -- display name from the Entra ID token
    CreatedByOid  NVARCHAR(100)    NULL,      -- object id from the Entra ID token
    CreatedAt     DATETIME2        NOT NULL CONSTRAINT DF_Tasks_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt     DATETIME2        NOT NULL CONSTRAINT DF_Tasks_UpdatedAt DEFAULT SYSUTCDATETIME(),

    CONSTRAINT PK_Tasks PRIMARY KEY (Id),
    CONSTRAINT CK_Tasks_Status   CHECK (Status   IN (N'Pending', N'InProgress', N'Completed')),
    CONSTRAINT CK_Tasks_Priority CHECK (Priority IN (N'Low', N'Medium', N'High'))
);
GO

CREATE INDEX IX_Tasks_CreatedAt ON dbo.Tasks (CreatedAt DESC);
GO

-- Sample rows so you have data to look at on first run.
INSERT INTO dbo.Tasks (Title, Description, Status, Priority, CreatedBy)
VALUES
  (N'Register the Entra ID application',
   N'Create the app registration, expose an API scope and add the SPA redirect URIs.',
   N'Completed', N'High', N'Setup'),
  (N'Provision Azure SQL Database',
   N'Create the server + database, allow your IP in the firewall, run schema.sql.',
   N'Completed', N'High', N'Setup'),
  (N'Deploy the API to App Service',
   N'Enable Managed Identity and connect Application Insights.',
   N'InProgress', N'High', N'Setup'),
  (N'Deploy the React app to Static Web Apps',
   N'Configure the build settings and environment variables.',
   N'Pending', N'High', N'Setup'),
  (N'Verify end-to-end monitoring',
   N'Sign in, create a task, and confirm requests + custom events in Application Insights.',
   N'Pending', N'Medium', N'Setup');
GO
