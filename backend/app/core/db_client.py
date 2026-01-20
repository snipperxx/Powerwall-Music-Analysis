# app/core/db_client.py
"""
Database client for remote DuckDB via HTTP API
Handles all SQL queries through the REST endpoint
"""
import os
import requests
from requests.auth import HTTPBasicAuth
from typing import List, Dict, Any, Optional


class DatabaseClient:
    """Remote DuckDB client using HTTP API"""
    
    def __init__(self):
        self.db_url = os.environ.get('DB_URL')
        self.db_user = os.environ.get('DB_USER')
        self.db_pass = os.environ.get('DB_PASS')
        self.timeout = int(os.environ.get('DB_TIMEOUT', 30))
        
        if not all([self.db_url, self.db_user, self.db_pass]):
            raise ValueError("Missing required DB credentials in environment variables")
        
        print(f"[DB Client] Initialized with URL: {self.db_url}")
    
    def execute_query(self, sql: str) -> List[tuple]:
        """
        Execute a SQL query and return results as list of tuples
        
        Args:
            sql: SQL query string
            
        Returns:
            List of tuples containing query results
            
        Raises:
            Exception: If query fails
        """
        try:
            response = requests.post(
                self.db_url,
                headers={
                    'accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                json={'sql': sql},
                auth=HTTPBasicAuth(self.db_user, self.db_pass),
                timeout=self.timeout
            )
            
            response.raise_for_status()
            
            # Parse response
            data = response.json()
            
            # Handle different response formats
            if isinstance(data, dict):
                # If response has 'data' key, use it
                if 'data' in data:
                    rows = data['data']
                elif 'rows' in data:
                    rows = data['rows']
                elif 'result' in data:
                    rows = data['result']
                else:
                    # Assume the dict itself is the result
                    rows = [data]
            elif isinstance(data, list):
                rows = data
            else:
                rows = []
            
            # Convert to list of tuples for compatibility with DuckDB interface
            if rows and isinstance(rows[0], dict):
                # Convert list of dicts to list of tuples
                result = [tuple(row.values()) for row in rows]
            elif rows and isinstance(rows[0], (list, tuple)):
                result = [tuple(row) for row in rows]
            else:
                result = rows
            
            return result
            
        except requests.exceptions.Timeout:
            print(f"[DB Client] ERROR: Query timeout after {self.timeout}s")
            raise Exception(f"Database query timeout")
        except requests.exceptions.RequestException as e:
            print(f"[DB Client] ERROR: Request failed: {e}")
            raise Exception(f"Database request failed: {str(e)}")
        except Exception as e:
            print(f"[DB Client] ERROR: Query error: {e}")
            raise
    
    def fetchall(self, sql: str) -> List[tuple]:
        """
        Execute query and fetch all results
        Alias for execute_query for compatibility
        """
        return self.execute_query(sql)
    
    def fetchone(self, sql: str) -> Optional[tuple]:
        """
        Execute query and fetch first result
        """
        results = self.execute_query(sql)
        return results[0] if results else None


# Singleton instance
_db_client = None


def get_db_client() -> DatabaseClient:
    """
    Get singleton database client instance
    
    Returns:
        DatabaseClient instance
    """
    global _db_client
    if _db_client is None:
        _db_client = DatabaseClient()
    return _db_client


def execute_sql(sql: str) -> List[tuple]:
    """
    Convenience function to execute SQL query
    
    Args:
        sql: SQL query string
        
    Returns:
        List of tuples containing query results
    """
    client = get_db_client()
    return client.execute_query(sql)
